import type { ResponseFormat, TypedResponse } from './types'
import type { StatusCode } from './utils/http-status'

export type RedirectStatus = 301 | 302 | 303 | 307 | 308

const REDIRECT_STATUSES: ReadonlySet<number> = new Set<number>([301, 302, 303, 307, 308])

type CodeFor<F extends ResponseFormat> = F extends 'redirect' ? RedirectStatus : StatusCode

/**
 * A Reply is an HTTP response declaration that has not been materialized yet.
 *
 * `.status()` returns an independent branch with a refined status code.
 * `.header()` and `.append()` change headers on the current branch. Call
 * `.toResponse()` to materialize the reply as a native Response; Luceo does this
 * at handler, error, not-found, and response-assignment boundaries.
 */
export class Reply<
  T = unknown,
  U extends StatusCode = StatusCode,
  F extends ResponseFormat = ResponseFormat,
> implements TypedResponse<T, U, F> {
  declare readonly _data: T
  declare readonly _status: U
  declare readonly _format: F

  #value: T
  #code: U
  readonly #format: F
  #headers?: Headers

  /** Creates a reply from a response value. */
  constructor(value: T, code: U, format: F, headers?: HeadersInit) {
    if (format === 'redirect') {
      if (!REDIRECT_STATUSES.has(code)) {
        throw new RangeError(`Invalid redirect status: ${code}`)
      }
      if (!new Headers(headers).get('Location')) {
        throw new TypeError('Redirect replies require a Location header')
      }
    }
    this.#value = value
    this.#code = code
    this.#format = format
    if (headers !== undefined) {
      this.#headers = new Headers(headers)
    }
  }

  /**
   * Set, append, or remove a response header on this reply branch.
   */
  header(name: string, value?: string, options?: { append?: boolean }): this {
    const headers = (this.#headers ??= new Headers())
    if (value === undefined) {
      headers.delete(name)
    } else if (options?.append) {
      headers.append(name, value)
    } else {
      headers.set(name, value)
    }
    return this
  }

  /**
   * Append a response header without replacing earlier values.
   */
  append(name: string, value: string): this {
    return this.header(name, value, { append: true })
  }

  /**
   * Return a new reply branch with a refined HTTP status code.
   */
  status<const Code extends CodeFor<F>>(code: Code): Reply<T, Code, F> {
    if (this.#format === 'redirect' && !REDIRECT_STATUSES.has(code)) {
      throw new RangeError(`Invalid redirect status: ${code}`)
    }
    return new Reply<T, Code, F>(
      this.#value,
      code,
      this.#format,
      this.#headers ? new Headers(this.#headers) : undefined
    )
  }

  /**
   * Materialize this reply as a fresh native Response.
   */
  toResponse(): Response {
    const headers = this.#headers
    const format = this.#format as ResponseFormat
    if (format === 'redirect') {
      if (!REDIRECT_STATUSES.has(this.#code)) {
        throw new RangeError(`Invalid redirect status: ${this.#code}`)
      }
      if (!headers?.get('Location')) {
        throw new TypeError('Redirect replies require a Location header')
      }
      return new Response(null, { status: this.#code, headers })
    }
    if (format === 'json') {
      const body = JSON.stringify(this.#value)
      if (body === undefined) {
        throw new TypeError('Value is not JSON serializable')
      }
      const responseHeaders = new Headers(headers)
      if (!responseHeaders.has('Content-Type')) {
        responseHeaders.set('Content-Type', 'application/json')
      }
      return new Response(body, { status: this.#code, headers: responseHeaders })
    }
    if (format === 'html' && !headers?.has('Content-Type')) {
      const responseHeaders = new Headers(headers)
      responseHeaders.set('Content-Type', 'text/html; charset=UTF-8')
      return new Response(this.#value as BodyInit | null, {
        status: this.#code,
        headers: responseHeaders,
      })
    }
    return new Response(this.#value as BodyInit | null, {
      status: this.#code,
      headers,
    })
  }

  /**
   * Native response readers for interoperability. Each read materializes the
   * reply; use `toResponse()` when you need to consume the body more than once.
   */
  get headers(): Headers {
    return this.toResponse().headers
  }

  get ok(): boolean {
    return this.toResponse().ok
  }

  get statusText(): string {
    return this.toResponse().statusText
  }

  get body(): ReadableStream<Uint8Array<ArrayBuffer>> | null {
    return this.toResponse().body
  }

  get bodyUsed(): boolean {
    return this.toResponse().bodyUsed
  }

  get redirected(): boolean {
    return this.toResponse().redirected
  }

  get type(): ResponseType {
    return this.toResponse().type
  }

  get url(): string {
    return this.toResponse().url
  }

  json(): Promise<T> {
    return this.toResponse().json() as Promise<T>
  }

  text(): Promise<string> {
    return this.toResponse().text()
  }

  arrayBuffer(): Promise<ArrayBuffer> {
    return this.toResponse().arrayBuffer()
  }

  blob(): Promise<Blob> {
    return this.toResponse().blob()
  }

  bytes(): Promise<Uint8Array<ArrayBuffer>> {
    return this.toResponse().bytes()
  }

  formData(): Promise<FormData> {
    return this.toResponse().formData()
  }

  clone(): Response {
    return this.toResponse().clone()
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyReply = Reply<any, any, any>

export const isReply = (value: unknown): value is AnyReply => value instanceof Reply
