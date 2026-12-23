import { ErrorHandlerFailure, isErrorHandlerFailure, toError } from './compose'
import { Reply, getReplyHeaderState, isReply } from './reply'
import type { AnyReply } from './reply'
import { LuceoRequest } from './request'
import type { Result } from './router'
import type {
  Env,
  ErrorHandler,
  FetchEventLike,
  H,
  Input,
  NotFoundHandler,
  RouterRoute,
} from './types'
import { HtmlEscapedCallbackPhase, resolveCallback } from './utils/html'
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
  ): Reply<string, 200, 'html'> | Promise<Reply<string, 200, 'html'>>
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
type AnyReplyRenderer = (
  ...args: Parameters<Renderer>
) => Response | AnyReply | Promise<Response | AnyReply>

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
  /**
   * The error handler of the app that handles the current route.
   * A handler called without the app, such as one made by `composeHandlers()`, uses it.
   *
   * @internal
   */
  readonly errorHandler: ErrorHandler<E> | undefined
  /**
   * `.env` can get bindings (environment variables, secrets, KV namespaces, D1 database, R2 bucket etc.) in Cloudflare Workers.
   *
   * @see {@link https://github.com/honojs/hono/tree/main/docs/api/context#env}
   *
   * @example
   * ```ts
   * // Environment object for Cloudflare Workers
   * app.get('*', async c => {
   *   const counter = c.env.COUNTER
   * })
   * ```
   */
  env: E['Bindings'] = {}
  #var?: Variables<E>
  finalized: boolean = false
  /**
   * `.error` can get the error object from the middleware if the Handler throws an error.
   *
   * @see {@link https://github.com/honojs/hono/tree/main/docs/api/context#error}
   *
   * @example
   * ```ts
   * app.use('*', async (c, next) => {
   *   await next()
   *   if (c.error) {
   *     // do something...
   *   }
   * })
   * ```
   */
  error: Error | undefined

  #executionCtx: FetchEventLike | ExecutionContext | undefined
  #res: Response | undefined
  #layout: Layout<PropsForRenderer & { Layout: Layout }> | undefined
  #renderer: Renderer | undefined
  #notFoundHandler: NotFoundHandler<E> | undefined
  #headers = new Headers()
  #finalizedContentType: string | undefined

  #matchResult: Result<[H, RouterRoute]> | undefined
  #path: string | undefined

  /**
   * Creates an instance of the Context class.
   *
   * @param req - The Request object.
   * @param options - Optional configuration options for the context.
   */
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

  /**
   * `.req` is the instance of {@link LuceoRequest}.
   */
  get req(): LuceoRequest<P, I['out']> {
    this.#req ??= new LuceoRequest(this.#rawRequest, this.#path, this.#matchResult)
    return this.#req
  }

  /**
   * @see {@link https://github.com/honojs/hono/tree/main/docs/api/context#event}
   * The FetchEvent associated with the current request.
   *
   * @throws Will throw an error if the context does not have a FetchEvent.
   */
  get event(): FetchEventLike {
    if (this.#executionCtx && 'respondWith' in this.#executionCtx) {
      return this.#executionCtx
    } else {
      throw Error('This context has no FetchEvent')
    }
  }

  /**
   * @see {@link https://github.com/honojs/hono/tree/main/docs/api/context#executionctx}
   * The ExecutionContext associated with the current request.
   *
   * @throws Will throw an error if the context does not have an ExecutionContext.
   */
  get executionCtx(): ExecutionContext {
    if (this.#executionCtx) {
      return this.#executionCtx as ExecutionContext
    } else {
      throw Error('This context has no ExecutionContext')
    }
  }

  /**
   * @see {@link https://github.com/honojs/hono/tree/main/docs/api/context#res}
   * The Response object for the current request.
   */
  get res(): Response {
    if (!this.#res) {
      this.#res = new Response(null, { headers: this.#headers })
      this.#headers = this.#res.headers
    }
    return this.#res
  }

  set res(value: Response | AnyReply | undefined) {
    if (!value) {
      this.#res = undefined
      this.#headers = new Headers()
      this.#finalizedContentType = undefined
      this.finalized = false
      return
    }

    const reply = isReply(value)
    const next = reply ? value.toResponse() : value
    this.#res = next === this.#res ? next : this.#mergeHeaders(next, reply ? value : undefined)
    this.#headers = this.#res.headers
    this.#finalizedContentType = this.#headers.get('content-type') ?? undefined
    this.finalized = true
  }

  #mergeHeaders(response: Response, reply?: AnyReply): Response {
    const previous = this.#headers
    const headers = new Headers(response.headers)
    let changed = false

    if (reply) {
      const state = getReplyHeaderState(reply)
      for (const name of state.inherited) {
        if (state.operations.has(name) || name === 'set-cookie') continue
        if (previous.has(name)) {
          const value = previous.get(name)!
          if (headers.get(name) !== value) {
            headers.set(name, value)
            changed = true
          }
        } else if (headers.has(name)) {
          headers.delete(name)
          changed = true
        }
      }

      for (const [name, entry] of previous) {
        if (name === 'set-cookie' || state.operations.has(name)) continue
        if (
          name === 'content-type' &&
          this.#finalizedContentType !== undefined &&
          entry === this.#finalizedContentType
        ) {
          continue
        }
        if (headers.get(name) !== entry) {
          headers.set(name, entry)
          changed = true
        }
      }

      for (const [name, operation] of state.operations) {
        if (name === 'set-cookie' || operation !== 'append') continue
        const inherited = previous.get(name)
        const value = [
          ...(inherited === null ? [] : [inherited]),
          ...(state.appended.get(name) ?? []),
        ].join(', ')
        if (headers.get(name) !== value) {
          headers.set(name, value)
          changed = true
        }
      }

      const operation = state.operations.get('set-cookie')
      if (operation !== 'set' && operation !== 'delete') {
        const cookies = [...previous.getSetCookie(), ...state.cookies]
        const ownCookies = headers.getSetCookie()
        if (
          cookies.length !== ownCookies.length ||
          cookies.some((cookie, index) => cookie !== ownCookies[index])
        ) {
          headers.delete('set-cookie')
          for (const cookie of cookies) {
            headers.append('set-cookie', cookie)
          }
          changed = true
        }
      }

      return this.#withMutableHeaders(response, headers, changed)
    }

    for (const [key, entry] of previous) {
      if (key === 'set-cookie' || key === 'content-type') continue
      if (!headers.has(key)) {
        headers.set(key, entry)
        changed = true
      }
    }

    const previousCookies = previous.getSetCookie()
    if (previousCookies.length) {
      const ownCookies = headers.getSetCookie()
      headers.delete('set-cookie')
      for (const cookie of previousCookies) {
        headers.append('set-cookie', cookie)
      }
      for (const cookie of ownCookies) {
        if (!previousCookies.includes(cookie)) {
          headers.append('set-cookie', cookie)
        }
      }
      changed = true
    }

    return this.#withMutableHeaders(response, headers, changed)
  }

  #withMutableHeaders(response: Response, headers: Headers, changed: boolean): Response {
    if (!changed && this.#hasMutableHeaders(response.headers)) return response
    if (response.status === 0) return response
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  }

  #hasMutableHeaders(headers: Headers): boolean {
    const probe = 'x-luceo-header-probe'
    const previous = headers.get(probe)
    try {
      headers.set(probe, '1')
      if (previous === null) {
        headers.delete(probe)
      } else {
        headers.set(probe, previous)
      }
      return true
    } catch {
      return false
    }
  }

  /** @internal Resolve handler results, including the single-handler fallback. */
  respond(
    result: Response | AnyReply | void | Promise<Response | AnyReply | void>
  ): Response | Promise<Response> {
    if (result instanceof Promise) return result.then((value) => this.respond(value))
    if (result !== undefined && result !== null) this.res = result as Response | AnyReply
    if (this.finalized) return this.res
    const fallback = this.notFound()
    if (fallback instanceof Promise) {
      return fallback.then((value) => {
        this.res = value ?? new Response(null, { status: 404 })
        return this.res
      })
    }
    this.res = fallback ?? new Response(null, { status: 404 })
    return this.res
  }

  /** @internal Handle a failure once and isolate failures of the error handler itself. */
  handleError(
    error: unknown,
    handler: ErrorHandler<E> | undefined = this.errorHandler
  ): Response | Promise<Response> {
    if (!handler) throw error
    const normalized = toError(error)
    this.error = normalized
    try {
      const response = this.respond(handler(normalized, this))
      if (response instanceof Promise) {
        return response.catch((cause) => Promise.reject(new ErrorHandlerFailure(cause)))
      }
      return response
    } catch (cause) {
      if (isErrorHandlerFailure(cause)) throw cause
      throw new ErrorHandlerFailure(cause)
    }
  }

  /**
   * `.render()` can create a response within a layout.
   *
   * @see {@link https://github.com/honojs/hono/tree/main/docs/api/context#render-setrenderer}
   *
   * @example
   * ```ts
   * app.get('/', (c) => {
   *   return c.render('Hello!')
   * })
   * ```
   */
  get render(): Renderer {
    return (...args) => {
      this.#renderer ??= ((content: string | Promise<string>) =>
        this.html(content)) as unknown as Renderer
      return this.#renderer!(...args)
    }
  }

  /**
   * Sets the layout for the response.
   *
   * @param layout - The layout to set.
   * @returns The layout function.
   */
  get setLayout(): (
    layout: Layout<PropsForRenderer & { Layout: Layout }>
  ) => Layout<PropsForRenderer & { Layout: Layout }> {
    return (layout) => (this.#layout = layout)
  }

  /**
   * Gets the current layout for the response.
   *
   * @returns The current layout function.
   */
  get getLayout(): () => Layout<PropsForRenderer & { Layout: Layout }> | undefined {
    return () => this.#layout
  }

  /**
   * `.setRenderer()` can set the layout in the custom middleware.
   *
   * @see {@link https://github.com/honojs/hono/tree/main/docs/api/context#render-setrenderer}
   *
   * @example
   * ```tsx
   * app.use('*', async (c, next) => {
   *   c.setRenderer((content) => {
   *     return c.html(
   *       <html>
   *         <body>
   *           <p>{content}</p>
   *         </body>
   *       </html>
   *     )
   *   })
   *   await next()
   * })
   * ```
   */
  get setRenderer(): (renderer: AnyReplyRenderer) => void {
    return (renderer) => {
      this.#renderer = renderer as unknown as Renderer
    }
  }

  /** A single mutable, request-local dictionary shared by middleware and handlers. */
  get var(): Variables<E> {
    return (this.#var ??= Object.create(null))
  }

  #replyHeaders(dropDefaultContentType: boolean): Headers {
    const headers = new Headers(this.#headers)
    if (
      dropDefaultContentType &&
      this.#finalizedContentType !== undefined &&
      headers.get('content-type') === this.#finalizedContentType
    ) {
      headers.delete('content-type')
    }
    return headers
  }

  /** Native responses for streaming, static assets and HTTP exceptions. */
  newResponse(body: BodyInit | null, init?: ResponseInit): Response {
    const headers = new Headers(this.#headers)
    if (init?.headers) {
      for (const [key, value] of new Headers(init.headers)) {
        if (key === 'set-cookie') {
          headers.append(key, value)
        } else {
          headers.set(key, value)
        }
      }
    }
    return new Response(body, { status: init?.status, statusText: init?.statusText, headers })
  }

  get body() {
    return <T extends BodyInit | null>(value: T) =>
      new Reply(value, 200, 'body', this.#replyHeaders(false), { inherited: true })
  }

  get text() {
    return <T extends string>(value: T) =>
      new Reply(value, 200, 'text', this.#replyHeaders(true), { inherited: true })
  }

  get json() {
    return <T extends JSONValue | {} | InvalidJSONValue>(value: T) =>
      new Reply(value as JSONParsed<T>, 200, 'json', this.#replyHeaders(true), { inherited: true })
  }

  get html() {
    return <T extends string | Promise<string>>(value: T) => {
      const headers = this.#replyHeaders(true)
      const render = (html: string) => new Reply(html, 200, 'html', headers, { inherited: true })
      return (
        typeof value === 'object'
          ? resolveCallback(value, HtmlEscapedCallbackPhase.Stringify, false, {}).then(render)
          : render(value)
      ) as T extends string ? Reply<T, 200, 'html'> : Promise<Reply<string, 200, 'html'>>
    }
  }

  xml(value: string) {
    return this.body(value).header('Content-Type', 'application/xml; charset=UTF-8')
  }

  download(value: BodyInit, filename: string) {
    const encoded = encodeURIComponent(filename).replace(
      /['()*]/g,
      (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase()
    )
    return this.body(value).header('Content-Disposition', "attachment; filename*=UTF-8''" + encoded)
  }

  get redirect() {
    return (location: string | URL) => {
      const url = String(location)
      const headers = new Headers(this.#headers)
      // eslint-disable-next-line no-control-regex
      headers.set('Location', /[^\x00-\xFF]/.test(url) ? encodeURI(url) : url)
      return new Reply(undefined, 302, 'redirect', headers, {
        inherited: true,
        ownedHeaders: ['Location'],
      })
    }
  }

  get noContent() {
    return () => new Reply(null, 204, 'body', this.#replyHeaders(false), { inherited: true })
  }

  /** Leave custom replies deferred until the normal dispatch boundary. */
  get notFound() {
    return () =>
      this.#notFoundHandler ? this.#notFoundHandler(this) : new Response(null, { status: 404 })
  }
}
