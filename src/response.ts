import type { ResponseFormat, TypedResponse } from './types'
import { generateCookie } from './utils/cookie'
import type { CookieOptions } from './utils/cookie'
import { HtmlEscapedCallbackPhase, resolveCallback } from './utils/html'
import type { ContentfulStatusCode, ContentlessStatusCode, StatusCode } from './utils/http-status'
import type { InvalidJSONValue, JSONParsed, JSONValue } from './utils/types'

const REDIRECT_STATUSES = [301, 302, 303, 307, 308] as const
const CONTENTLESS_STATUSES: readonly ContentlessStatusCode[] = [101, 204, 205, 304]

export type RedirectStatus = (typeof REDIRECT_STATUSES)[number]
export type ResponseBody = string | ArrayBuffer | Blob | ReadableStream | Uint8Array<ArrayBuffer>

type RetainedStatus<U extends StatusCode> = [StatusCode] extends [U]
  ? 200
  : U extends ContentfulStatusCode
    ? U
    : 200

type CodeFor<T, F extends ResponseFormat> = F extends 'redirect'
  ? RedirectStatus
  : [F, T] extends ['body', null]
    ? StatusCode
    : F extends 'body' | 'json' | 'html' | 'text'
      ? ContentfulStatusCode
      : StatusCode

/**
 * A request-local mutable HTTP response. Metadata methods return a typed view
 * of the same object; body factories replace its body and representation.
 */
export class LuceoResponse<
  T = unknown,
  U extends StatusCode = StatusCode,
  F extends ResponseFormat = ResponseFormat,
> implements TypedResponse<T, U, F> {
  declare readonly _data: T
  declare readonly _status: U
  declare readonly _format: F

  #body: unknown = null
  #status: StatusCode = 200
  #statusText: string | undefined
  #format: ResponseFormat = 'body'
  #headers = new Headers()
  #passthrough: Response | undefined
  #nativeSnapshot: string | undefined
  #generation = 0
  #projectedGeneration = -1
  #contentTypeExplicit = false
  #defaultContentType: string | undefined

  get statusCode(): StatusCode {
    return this.#status
  }

  get ok(): boolean {
    return this.#status >= 200 && this.#status < 300
  }

  get headers(): Headers {
    // Middleware observes the same finalized headers as the HTTP boundary.
    this.toResponse()
    return this.#headers
  }

  status<Code extends CodeFor<T, F>>(code: Code): LuceoResponse<T, Code, F> {
    if (this.#format === 'redirect' && !REDIRECT_STATUSES.includes(code as RedirectStatus)) {
      throw new RangeError(`Invalid redirect status: ${code}`)
    }
    this.#status = code
    this.#generation++
    return this as unknown as LuceoResponse<T, Code, F>
  }

  /** Set, append, or remove a response header on this response. */
  header(name: string, value?: string, options?: { append?: boolean }): LuceoResponse<T, U, F> {
    const key = name.toLowerCase()
    if (key === 'content-type') this.#contentTypeExplicit = value !== undefined
    if (value === undefined) {
      this.#headers.delete(key)
    } else if (options?.append) {
      this.#headers.append(key, value)
    } else {
      this.#headers.set(key, value)
    }
    return this
  }

  /**
   * Set a cookie. Omitting the value expires it with the same options.
   * Every call appends a separate Set-Cookie line.
   */
  cookie(name: string, value?: string, options?: CookieOptions): LuceoResponse<T, U, F> {
    const deleting = value === undefined
    this.#headers.append(
      'set-cookie',
      generateCookie(name, deleting ? '' : value, deleting ? { ...options, maxAge: 0 } : options)
    )
    return this
  }

  body(value: null): LuceoResponse<null, 200, 'body'>
  body<Value extends string>(value: Value): LuceoResponse<Value, 200, 'body'>
  body(value: Exclude<BodyInit, string | null>): LuceoResponse<ArrayBuffer, 200, 'body'>
  body(value: BodyInit | null): LuceoResponse<ArrayBuffer, StatusCode, 'body'>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body(value: BodyInit | null): LuceoResponse<any, any, 'body'> {
    this.#retainContentfulStatus()
    this.#prepareContentType()
    this.#body = value
    this.#format = 'body'
    this.#generation++
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return this as unknown as LuceoResponse<any, any, 'body'>
  }

  text<Value extends string>(value: Value): LuceoResponse<Value, RetainedStatus<U>, 'text'> {
    this.#retainContentfulStatus()
    this.#prepareContentType()
    this.#body = value
    this.#format = 'text'
    this.#generation++
    return this as unknown as LuceoResponse<Value, RetainedStatus<U>, 'text'>
  }

  json<Value extends JSONValue | {} | InvalidJSONValue>(
    value: Value
  ): LuceoResponse<JSONParsed<Value>, RetainedStatus<U>, 'json'> {
    this.#retainContentfulStatus()
    this.#prepareContentType()
    this.#body = value
    this.#format = 'json'
    this.#generation++
    return this as unknown as LuceoResponse<JSONParsed<Value>, RetainedStatus<U>, 'json'>
  }

  html(value: string): LuceoResponse<string, RetainedStatus<U>, 'html'>
  html(value: Promise<string>): Promise<LuceoResponse<string, RetainedStatus<U>, 'html'>>
  html(
    value: string | Promise<string>
  ):
    | LuceoResponse<string, RetainedStatus<U>, 'html'>
    | Promise<LuceoResponse<string, RetainedStatus<U>, 'html'>>
  html(
    value: string | Promise<string>
  ):
    | LuceoResponse<string, RetainedStatus<U>, 'html'>
    | Promise<LuceoResponse<string, RetainedStatus<U>, 'html'>> {
    this.#retainContentfulStatus()
    this.#prepareContentType()
    this.#format = 'html'
    this.#body = value
    this.#generation++
    const view = this as unknown as LuceoResponse<string, RetainedStatus<U>, 'html'>
    if (typeof value === 'string') return view
    return resolveCallback(value, HtmlEscapedCallbackPhase.Stringify, false, {}).then((html) => {
      if (this.#body === value) this.#body = html
      return view
    })
  }

  xml(value: string): LuceoResponse<string, RetainedStatus<U>, 'text'> {
    this.text(value)
    this.#headers.set('content-type', 'application/xml; charset=UTF-8')
    this.#defaultContentType = 'application/xml; charset=UTF-8'
    return this as unknown as LuceoResponse<string, RetainedStatus<U>, 'text'>
  }

  download(value: BodyInit, filename: string): LuceoResponse<BodyInit, RetainedStatus<U>, 'body'> {
    this.body(value)
    const encoded = encodeURIComponent(filename).replace(
      /['()*]/g,
      (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase()
    )
    this.#headers.set('content-disposition', "attachment; filename*=UTF-8''" + encoded)
    return this as unknown as LuceoResponse<BodyInit, RetainedStatus<U>, 'body'>
  }

  redirect(location: string | URL): LuceoResponse<null, 302, 'redirect'> {
    this.#prepareContentType()
    const url = String(location)
    this.#body = null
    this.#status = 302
    this.#format = 'redirect'
    this.#generation++
    this.#headers.set(
      'location',
      // eslint-disable-next-line no-control-regex
      /[^\x00-\xFF]/.test(url) ? encodeURI(url) : url
    )
    return this as unknown as LuceoResponse<null, 302, 'redirect'>
  }

  noContent(): LuceoResponse<null, 204, 'body'> {
    this.#prepareContentType()
    this.#body = null
    this.#status = 204
    this.#format = 'body'
    this.#generation++
    return this as unknown as LuceoResponse<null, 204, 'body'>
  }

  /** Reset all response state before rendering a fresh error or not-found response. */
  clear(): LuceoResponse {
    this.#body = null
    this.#status = 200
    this.#statusText = undefined
    this.#format = 'body'
    this.#headers = new Headers()
    this.#passthrough = undefined
    this.#nativeSnapshot = undefined
    this.#contentTypeExplicit = false
    this.#defaultContentType = undefined
    this.#generation++
    this.#projectedGeneration = -1
    return this as unknown as LuceoResponse
  }

  #prepareContentType(): void {
    if (
      !this.#contentTypeExplicit &&
      this.#defaultContentType !== undefined &&
      this.#headers.get('content-type') === this.#defaultContentType
    ) {
      this.#headers.delete('content-type')
    }
    this.#defaultContentType = undefined
  }

  #retainContentfulStatus(): void {
    if (CONTENTLESS_STATUSES.includes(this.#status as ContentlessStatusCode)) this.#status = 200
  }

  /** @internal Inspect mutable headers without encoding a pending body. */
  $pendingHeaders(): Headers {
    this.#prepareContentType()
    return this.#headers
  }

  #headerSnapshot(): string {
    return JSON.stringify([...this.#headers.entries(), this.#headers.getSetCookie()])
  }

  /** Adapt a native response without reading or locking its body stream. */
  static fromResponse(response: Response): LuceoResponse {
    if (response instanceof LuceoResponse) return response
    const adapted = new LuceoResponse()
    adapted.#passthrough = response
    adapted.#projectedGeneration = adapted.#generation
    adapted.#status = response.status as StatusCode
    adapted.#statusText = response.statusText ?? ''
    adapted.#headers = new Headers(response.headers)
    adapted.#body = response.body
    adapted.#format = 'body'
    adapted.#nativeSnapshot = adapted.#headerSnapshot()
    adapted.#defaultContentType = adapted.#headers.get('content-type') ?? undefined
    return adapted
  }

  get native(): boolean {
    return this.#passthrough !== undefined
  }

  /** Materialize at the HTTP boundary, after middleware has finished modifying it. */
  toResponse(): Response {
    const cached = this.#passthrough
    const sourceUnchanged =
      cached !== undefined &&
      this.#projectedGeneration === this.#generation &&
      this.#status === cached.status &&
      (this.#statusText ?? '') === (cached.statusText ?? '')
    if (this.#format === 'redirect' && !this.#headers.get('location')) {
      throw new TypeError('Redirect responses require a Location header')
    }
    let body: BodyInit | null
    if (cached && sourceUnchanged) {
      if (this.#headerSnapshot() === this.#nativeSnapshot) return cached as Response
      if (cached.status < 200 || cached.body?.locked || cached.bodyUsed) {
        try {
          for (const key of Array.from(cached.headers.keys())) {
            if (!this.#headers.has(key)) cached.headers.delete(key)
          }
          for (const [key, value] of this.#headers) cached.headers.set(key, value)
          cached.headers.delete('set-cookie')
          for (const cookie of this.#headers.getSetCookie()) {
            cached.headers.append('set-cookie', cookie)
          }
        } catch {
          // Some fetch responses expose immutable headers; keep their native view.
        }
        this.#nativeSnapshot = this.#headerSnapshot()
        return cached as Response
      }
      // Header-only changes keep the already materialized bytes and stream identity.
      body = cached.body
    } else {
      body = this.#body as BodyInit | null
      if (this.#format === 'redirect') {
        body = null
      } else if (this.#format === 'json') {
        body = JSON.stringify(this.#body)
        if (body === undefined) throw new TypeError('Value is not JSON serializable')
      }
    }
    if (this.#format === 'json' && !this.#headers.has('content-type')) {
      this.#headers.set('content-type', 'application/json')
      this.#defaultContentType = 'application/json'
    } else if (this.#format === 'html' && !this.#headers.has('content-type')) {
      this.#headers.set('content-type', 'text/html; charset=UTF-8')
      this.#defaultContentType = 'text/html; charset=UTF-8'
    }
    const response = new Response(body, {
      status: this.#status,
      statusText: this.#statusText,
      headers: this.#headers,
    })
    for (const [key, value] of response.headers) {
      if (!this.#headers.has(key)) {
        this.#headers.set(key, value)
        if (key === 'content-type' && this.#defaultContentType === undefined) {
          this.#defaultContentType = value
        }
      }
    }
    this.#passthrough = response
    this.#projectedGeneration = this.#generation
    this.#nativeSnapshot = this.#headerSnapshot()
    return response
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyResponse = LuceoResponse<any, any, any>
export const isLuceoResponse = (value: unknown): value is AnyResponse =>
  value instanceof LuceoResponse
