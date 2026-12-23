import { ErrorHandlerFailure, isErrorHandlerFailure } from './compose'
import { LuceoRequest } from './request'
import { LuceoResponse, isLuceoResponse } from './response'
import type { AnyResponse } from './response'
import type { Result } from './router'
import type {
  Env,
  ErrorHandler,
  FetchEventLike,
  H,
  Input,
  NotFoundHandler,
  ResponseFormat,
  RouterRoute,
} from './types'
import type { StatusCode } from './utils/http-status'
import type { InvalidJSONValue, IsAny, JSONParsed, JSONValue } from './utils/types'

/**
 * Data type can be a string, ArrayBuffer, Blob, Uint8Array (buffer), or ReadableStream.
 */
export type Data = string | ArrayBuffer | Blob | ReadableStream | Uint8Array<ArrayBuffer>

/**
 * Identity information for a user authenticated by Cloudflare Access.
 */
export interface CloudflareAccessIdentity extends Record<string, unknown> {
  email?: string
  name?: string
  user_uuid?: string
  account_id?: string
  iat?: number
  ip?: string
  amr?: string[]
  idp?: {
    id: string
    type: string
  }
  geo?: {
    country: string
  }
  groups?: Array<{
    id: string
    name: string
    email?: string
  }>
  devicePosture?: Record<string, unknown>
  is_warp?: boolean
  is_gateway?: boolean
}

/**
 * Cloudflare Access authentication information for the current request.
 */
export interface CloudflareAccessContext {
  readonly aud: string
  getIdentity(): Promise<CloudflareAccessIdentity | undefined>
}

/**
 * Interface for the execution context in a web worker or similar environment.
 */
export interface ExecutionContext {
  /**
   * Extends the lifetime of the event callback until the promise is settled.
   *
   * @param promise - A promise to wait for.
   */
  waitUntil(promise: Promise<unknown>): void
  /**
   * Allows the event to be passed through to subsequent event listeners.
   */
  passThroughOnException(): void
  /**
   * For compatibility with Wrangler 4.x.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  props: any
  /**
   * For compatibility with Wrangler 4.x.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  exports?: any
  /**
   * Cloudflare Access authentication information, when available.
   */
  readonly access?: CloudflareAccessContext
}

/**
 * Interface for context variable mapping.
 */
export interface ContextVariableMap {}

/**
 * Interface for context renderer.
 */
export interface ContextRenderer {}

/**
 * Interface representing a renderer for content.
 *
 * @interface DefaultRenderer
 * @param {string | Promise<string>} content - The content to be rendered, which can be either a string or a Promise resolving to a string.
 * @returns {Response | Promise<Response>} - The response after rendering the content, which can be either a Response or a Promise resolving to a Response.
 */
interface DefaultRenderer {
  (
    content: string | Promise<string>
  ): LuceoResponse<string, 200, 'html'> | Promise<LuceoResponse<string, 200, 'html'>>
}

/**
 * Renderer type which can either be a ContextRenderer or DefaultRenderer.
 */
export type Renderer = ContextRenderer extends Function ? ContextRenderer : DefaultRenderer

/**
 * Extracts the props for the renderer.
 */
export type PropsForRenderer = [...Required<Parameters<Renderer>>] extends [unknown, infer Props]
  ? Props
  : unknown

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Layout<T = Record<string, any>> = (props: T) => any

type Variables<E extends Env> =
  IsAny<E['Variables']> extends true
    ? ContextVariableMap & Record<PropertyKey, any>
    : Omit<ContextVariableMap, keyof E['Variables']> & E['Variables']

/**
 * Options for configuring the context.
 *
 * @template E - Environment type.
 */
type ContextOptions<E extends Env> = {
  /**
   * Bindings for the environment.
   */
  env: E['Bindings']
  /**
   * Execution context for the request.
   */
  executionCtx?: FetchEventLike | ExecutionContext | undefined
  /**
   * Handler for not found responses.
   */
  notFoundHandler?: NotFoundHandler<E>
  /**
   * Handler for errors.
   */
  errorHandler?: ErrorHandler<E>
  matchResult?: Result<[H, RouterRoute]>
  path?: string
}

export const TEXT_PLAIN = 'text/plain; charset=UTF-8'

export class Context<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  E extends Env = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  P extends string = any,
  I extends Input = {},
> {
  #rawRequest: Request
  #req: LuceoRequest<P, I['out']> | undefined
  /** @internal */
  readonly errorHandler: ErrorHandler<E> | undefined
  env: E['Bindings'] = {}
  #var?: Variables<E>
  error: Error | undefined
  #executionCtx: FetchEventLike | ExecutionContext | undefined
  #layout: Layout<PropsForRenderer & { Layout: Layout }> | undefined
  #renderer: Renderer | undefined
  #notFoundHandler: NotFoundHandler<E> | undefined
  #response: AnyResponse = new LuceoResponse()
  #committed = false
  #matchResult: Result<[H, RouterRoute]> | undefined
  #path: string | undefined

  constructor(req: Request, options?: ContextOptions<E>) {
    this.#rawRequest = req
    if (options) {
      this.#executionCtx = options.executionCtx
      this.env = options.env
      this.#notFoundHandler = options.notFoundHandler
      this.errorHandler = options.errorHandler
      this.#path = options.path
      this.#matchResult = options.matchResult
    }
  }

  /** Whether a handler or short-circuiting middleware has established a response. */
  get finalized(): boolean {
    return this.#committed
  }

  /**
   * The current request-local response. Read `statusCode` and `headers` to
   * inspect a downstream response, or use its methods to modify it in place.
   */
  get res(): AnyResponse {
    return this.#response
  }

  get req(): LuceoRequest<P, I['out']> {
    this.#req ??= new LuceoRequest(this.#rawRequest, this.#path, this.#matchResult)
    return this.#req
  }

  get event(): FetchEventLike {
    if (this.#executionCtx && 'respondWith' in this.#executionCtx) return this.#executionCtx
    throw Error('This context has no FetchEvent')
  }

  get executionCtx(): ExecutionContext {
    if (this.#executionCtx) return this.#executionCtx as ExecutionContext
    throw Error('This context has no ExecutionContext')
  }

  #resetResponse(preserveHeaders: boolean): void {
    if (!preserveHeaders) {
      this.#response.clear()
      return
    }
    const prepared = this.#response.$pendingHeaders()
    const cookies = prepared.getSetCookie()
    this.#response.clear()
    for (const [key, value] of prepared) {
      if (key !== 'set-cookie') this.#response.headers.set(key, value)
    }
    for (const cookie of cookies) this.#response.headers.append('set-cookie', cookie)
  }

  #replace(value: AnyResponse | Response | undefined): void {
    if (value === undefined) return
    if (isLuceoResponse(value)) {
      this.#response = value
      return
    }
    const previous = this.#response
    const cookies = previous.headers.getSetCookie()
    let merge = cookies.length > 0
    for (const [key] of previous.headers) {
      if (key !== 'content-type' && key !== 'set-cookie' && !value.headers.has(key)) {
        merge = true
        break
      }
    }
    if (!merge || value.status < 200 || value === previous.toResponse()) {
      this.#response = LuceoResponse.fromResponse(value)
      return
    }
    const headers = new Headers(value.headers)
    for (const [key, headerValue] of previous.headers) {
      if (key !== 'content-type' && key !== 'set-cookie' && !headers.has(key)) {
        headers.set(key, headerValue)
      }
    }
    if (cookies.length > 0) {
      const ownCookies = headers.getSetCookie()
      headers.delete('set-cookie')
      for (const cookie of [...cookies, ...ownCookies]) headers.append('set-cookie', cookie)
    }
    this.#response = LuceoResponse.fromResponse(
      new Response(value.body, {
        status: value.status,
        statusText: value.statusText,
        headers,
      })
    )
  }

  /** @internal Commit a handler result to the current response slot. */
  $commit(value: AnyResponse | Response): AnyResponse {
    this.#replace(value)
    this.#committed = true
    return this.#response
  }

  /** @internal Reset and render a fallback response through a callback. */
  async $fallback(render: (c: Context<E>) => unknown): Promise<AnyResponse> {
    this.#resetResponse(true)
    this.#committed = false
    const value = await render(this)
    if (value !== undefined && value !== null) this.$commit(value as AnyResponse | Response)
    else this.$commit(this.#response.clear().status(404))
    return this.#response
  }

  /** @internal Commit a middleware or handler result only when no response exists yet. */
  $commitResult(value: unknown): boolean {
    if (this.#committed) return false
    if (isLuceoResponse(value)) {
      this.$commit(value)
      return true
    }
    if (
      value !== null &&
      typeof value === 'object' &&
      'status' in value &&
      typeof value.status === 'number' &&
      'headers' in value
    ) {
      this.$commit(value as Response)
      return true
    }
    return false
  }

  /** @internal Turn a thrown value into a response without handling errors recursively. */
  async $handleError(error: unknown, handler = this.errorHandler): Promise<AnyResponse> {
    if (!handler) throw error
    const normalized =
      error instanceof Error
        ? error
        : new Error(typeof error === 'string' ? error : undefined, { cause: error })
    this.error = normalized
    // An HTTPException may carry this very response. Keep it intact so a
    // default handler can still read the body; other partial responses reset.
    const attached = (normalized as unknown as { res?: unknown }).res
    if (attached !== this.#response) this.#resetResponse(true)
    this.#committed = false
    try {
      const value = await handler(normalized, this)
      if (isLuceoResponse(value) || value instanceof Response) {
        return this.$commit(value)
      }
      if (value === undefined || value === null) {
        return this.$commit(this.#response.clear().status(500))
      }
      return this.#response
    } catch (err) {
      throw isErrorHandlerFailure(err) ? err : new ErrorHandlerFailure(err)
    }
  }

  /** @internal Materialize the final response. */
  $toResponse(): Response {
    return this.#response.toResponse()
  }

  // Response facade: all methods delegate to the same request-local object.

  status<Code extends StatusCode>(code: Code): LuceoResponse<unknown, Code, ResponseFormat> {
    return this.#response.status(code as never) as unknown as LuceoResponse<
      unknown,
      Code,
      ResponseFormat
    >
  }

  header(name: string, value?: string, options?: { append?: boolean }): AnyResponse {
    return this.#response.header(name, value, options)
  }

  cookie(
    name: string,
    value?: string,
    options?: import('./utils/cookie').CookieOptions
  ): AnyResponse {
    return this.#response.cookie(name, value, options)
  }

  get body(): {
    (value: null): LuceoResponse<null, 200, 'body'>
    <Value extends string>(value: Value): LuceoResponse<Value, 200, 'body'>
    (value: Exclude<BodyInit, string | null>): LuceoResponse<ArrayBuffer, 200, 'body'>
    (value: BodyInit | null): LuceoResponse<ArrayBuffer, StatusCode, 'body'>
  } {
    return ((value: BodyInit | null) => this.#response.body(value as never)) as {
      (value: null): LuceoResponse<null, 200, 'body'>
      <Value extends string>(value: Value): LuceoResponse<Value, 200, 'body'>
      (value: Exclude<BodyInit, string | null>): LuceoResponse<ArrayBuffer, 200, 'body'>
      (value: BodyInit | null): LuceoResponse<ArrayBuffer, StatusCode, 'body'>
    }
  }

  get text() {
    return <T extends string>(value: T) => this.#response.text(value)
  }

  get json() {
    return <T extends JSONValue | {} | InvalidJSONValue>(value: T) =>
      this.#response.json(value) as LuceoResponse<JSONParsed<T>, 200, 'json'>
  }

  get html(): {
    (value: string): LuceoResponse<string, 200, 'html'>
    (value: Promise<string>): Promise<LuceoResponse<string, 200, 'html'>>
    (
      value: string | Promise<string>
    ): LuceoResponse<string, 200, 'html'> | Promise<LuceoResponse<string, 200, 'html'>>
  } {
    return ((value: string | Promise<string>) => this.#response.html(value as never)) as {
      (value: string): LuceoResponse<string, 200, 'html'>
      (value: Promise<string>): Promise<LuceoResponse<string, 200, 'html'>>
      (
        value: string | Promise<string>
      ): LuceoResponse<string, 200, 'html'> | Promise<LuceoResponse<string, 200, 'html'>>
    }
  }

  get redirect() {
    return (location: string | URL) => this.#response.redirect(location)
  }

  get noContent() {
    return () => this.#response.noContent()
  }

  xml(value: string) {
    return this.#response.xml(value)
  }

  download(value: BodyInit, filename: string) {
    return this.#response.download(value, filename)
  }

  get render(): Renderer {
    return (...args) => {
      this.#renderer ??= ((content: string | Promise<string>) =>
        this.html(content)) as unknown as Renderer
      return this.#renderer!(...args)
    }
  }

  get setLayout(): (
    layout: Layout<PropsForRenderer & { Layout: Layout }>
  ) => Layout<PropsForRenderer & { Layout: Layout }> {
    return (layout) => (this.#layout = layout)
  }

  get getLayout(): () => Layout<PropsForRenderer & { Layout: Layout }> | undefined {
    return () => this.#layout
  }

  get setRenderer(): (
    renderer: (
      ...args: Parameters<Renderer>
    ) => Response | AnyResponse | Promise<Response | AnyResponse>
  ) => void {
    return (renderer) => {
      this.#renderer = renderer as unknown as Renderer
    }
  }

  get var(): Variables<E> {
    return (this.#var ??= Object.create(null))
  }

  /** Native response helper for streaming and static assets. */
  newResponse(body: BodyInit | null, init?: ResponseInit): Response {
    const headers = new Headers(this.#response.headers)
    if (init?.headers) {
      const extra = new Headers(init.headers)
      for (const [key, value] of extra) {
        if (key === 'set-cookie') headers.append(key, value)
        else headers.set(key, value)
      }
    }
    return new Response(body, {
      status: init?.status,
      statusText: init?.statusText,
      headers,
    })
  }

  get notFound(): () => AnyResponse | Promise<AnyResponse> {
    return () => {
      this.#resetResponse(true)
      if (!this.#notFoundHandler) return this.#response.status(404)
      const result = this.#notFoundHandler(this)
      return result instanceof Promise
        ? result.then((value) => this.#replaceNotFound(value))
        : this.#replaceNotFound(result)
    }
  }

  #replaceNotFound(value: unknown): AnyResponse {
    if (value instanceof Promise) return value.then((v) => this.#replaceNotFound(v)) as never
    if (isLuceoResponse(value)) return value
    if (value instanceof Response) return (this.#response = LuceoResponse.fromResponse(value))
    if (value === undefined || value === null) return this.#response.status(404)
    return this.#response
  }
}
