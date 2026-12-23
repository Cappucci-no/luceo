/**
 * @module
 * Deferred HTTP replies and their RPC metadata.
 */

import type { ResponseFormat, TypedResponse } from './types'
import { generateCookie } from './utils/cookie'
import type { CookieOptions } from './utils/cookie'
import type { ContentfulStatusCode, StatusCode } from './utils/http-status'

const REDIRECT_STATUSES = [301, 302, 303, 307, 308] as const

export type RedirectStatus = (typeof REDIRECT_STATUSES)[number]
export type AnyReply = Reply

const sharedHeaders = new WeakSet<Headers>()

type HeaderOperation = 'set' | 'append' | 'delete'

type ReplyHeaderState = {
  operations: ReadonlyMap<string, HeaderOperation>
  inherited: ReadonlySet<string>
  appended: ReadonlyMap<string, readonly string[]>
  cookies: readonly string[]
}

const replyStates = new WeakMap<AnyReply, () => ReplyHeaderState>()

/** @internal Header provenance used when a reply is committed to a context. */
export const getReplyHeaderState = (reply: AnyReply): ReplyHeaderState => replyStates.get(reply)!()

type CodeFor<T, F extends ResponseFormat> = F extends 'redirect'
  ? RedirectStatus
  : [F, T] extends ['body', null]
    ? StatusCode
    : F extends 'body' | 'json' | 'html' | 'text'
      ? ContentfulStatusCode
      : StatusCode

/**
 * An immutable deferred HTTP response. Status and metadata changes return a
 * new branch, so a reply can safely be prepared and extended before it is sent.
 * RPC metadata is erased at runtime.
 */
export class Reply<
  T = unknown,
  U extends StatusCode = StatusCode,
  F extends ResponseFormat = ResponseFormat,
> implements TypedResponse<T, U, F> {
  declare readonly _data: T
  declare readonly _status: U
  declare readonly _format: F

  readonly #value: T
  readonly #code: U
  readonly #format: F
  #headers?: Headers
  #operations = new Map<string, HeaderOperation>()
  #inheritedHeaders = new Set<string>()
  #appendedHeaders = new Map<string, string[]>()
  #ownedCookies: string[] = []

  constructor(
    value: T,
    code: U,
    format: F,
    headers?: HeadersInit,
    init?: { inherited?: boolean; ownedHeaders?: string[] }
  ) {
    this.#value = value
    this.#code = code
    this.#format = format
    if (headers !== undefined) {
      if (headers instanceof Headers && sharedHeaders.has(headers)) {
        this.#headers = headers
      } else {
        this.#headers = new Headers(headers)
      }
      const owned = new Set((init?.ownedHeaders ?? []).map((name) => name.toLowerCase()))
      for (const name of this.#headers!.keys()) {
        if (init?.inherited && !owned.has(name)) {
          this.#inheritedHeaders.add(name)
        } else {
          this.#operations.set(name, 'set')
        }
      }
      if (!init?.inherited) {
        this.#ownedCookies = this.#headers!.getSetCookie()
      }
    }

    if (format === 'redirect') {
      if (!REDIRECT_STATUSES.includes(code as RedirectStatus)) {
        throw new RangeError(`Invalid redirect status: ${code}`)
      }
      if (!this.#headers?.get('Location')) {
        throw new TypeError('Redirect replies require a Location header')
      }
    }
    replyStates.set(this, () => ({
      operations: this.#operations,
      inherited: this.#inheritedHeaders,
      appended: this.#appendedHeaders,
      cookies: this.#ownedCookies,
    }))
  }

  #branch<Code extends StatusCode>(code: Code): Reply<T, Code, F> {
    if (this.#headers) {
      sharedHeaders.add(this.#headers)
    }
    const next = new Reply(this.#value, code, this.#format, this.#headers)
    next.#operations = new Map(this.#operations)
    next.#inheritedHeaders = new Set(this.#inheritedHeaders)
    next.#appendedHeaders = new Map(
      [...this.#appendedHeaders].map(([name, values]) => [name, [...values]])
    )
    next.#ownedCookies = [...this.#ownedCookies]
    return next
  }

  status<Code extends CodeFor<T, F>>(code: Code): Reply<T, Code, F> {
    return this.#branch(code)
  }

  #mutableHeaders(): Headers {
    const headers = this.#headers
    if (headers && !sharedHeaders.has(headers)) {
      return headers
    }
    const writable = new Headers(headers)
    this.#headers = writable
    return writable
  }

  /**
   * Return a reply with a header set, appended, or removed. Omit the value
   * (or pass `undefined`) to remove it. Pass `{ append: true }` to retain
   * existing values, including separate Set-Cookie fields.
   */
  header(key: string, value?: string, options?: { append?: boolean }): Reply<T, U, F> {
    const next = this.#branch(this.#code)
    next.#applyHeader(key, value, options)
    return next
  }

  #applyHeader(key: string, value?: string, options?: { append?: boolean }): void {
    const name = key.toLowerCase()
    if (value === undefined) {
      if (this.#headers?.has(name)) {
        this.#mutableHeaders().delete(name)
      }
      this.#operations.set(name, 'delete')
      this.#appendedHeaders.delete(name)
      if (name === 'set-cookie') {
        this.#ownedCookies = []
      }
    } else if (options?.append) {
      this.#append(name, value)
    } else {
      this.#mutableHeaders().set(name, value)
      this.#operations.set(name, 'set')
      this.#appendedHeaders.delete(name)
      if (name === 'set-cookie') {
        this.#ownedCookies = [value]
      }
    }
  }

  #append(name: string, value: string): void {
    this.#mutableHeaders().append(name, value)
    const previous = this.#operations.get(name)
    if (previous !== 'set') {
      this.#operations.set(name, 'append')
      const appended = this.#appendedHeaders.get(name) ?? []
      appended.push(value)
      this.#appendedHeaders.set(name, appended)
    }
    if (name === 'set-cookie') {
      this.#ownedCookies.push(value)
    }
  }

  /**
   * Return a reply with a Set-Cookie field appended. Omit the value to expire
   * the cookie while preserving the options needed to identify it.
   */
  cookie(name: string, value: string, options?: CookieOptions): Reply<T, U, F>
  cookie(name: string, value?: undefined, options?: CookieOptions): Reply<T, U, F>
  cookie(name: string, value?: string, options?: CookieOptions): Reply<T, U, F> {
    const next = this.#branch(this.#code)
    const cookie =
      value === undefined
        ? generateCookie(name, '', { ...options, maxAge: 0 })
        : generateCookie(name, value, options)
    next.#append('set-cookie', cookie)
    return next
  }

  /** Materialize once at the HTTP boundary, after all header changes. */
  toResponse(): Response {
    const headers = this.#headers
    let body = this.#value as BodyInit | null

    if (this.#format === 'redirect') {
      // The chain can remove Location after construction.
      if (!headers?.get('Location')) {
        throw new TypeError('Redirect replies require a Location header')
      }
      body = null
    } else if (this.#format === 'json') {
      body = JSON.stringify(this.#value)
      if (body === undefined) {
        throw new TypeError('Value is not JSON serializable')
      }
    }

    const response = new Response(body, { status: this.#code, headers })
    if (this.#operations.get('content-type') === 'delete') {
      response.headers.delete('Content-Type')
    } else if (
      (this.#format === 'json' || this.#format === 'html') &&
      !headers?.has('Content-Type')
    ) {
      const type = this.#format === 'json' ? 'application/json' : 'text/html; charset=UTF-8'
      response.headers.set('Content-Type', type)
    }
    return response
  }
}

export const isReply = (value: unknown): value is AnyReply => value instanceof Reply
