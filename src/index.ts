/**
 * @module
 *
 * Luceo - Web Framework built on Web Standards
 *
 * @example
 * ```ts
 * import { Luceo } from 'luceo'
 * const app = new Luceo()
 *
 * app.get('/', (c) => c.text('Luceo!'))
 *
 * export default app
 * ```
 */

import { Luceo } from './luceo'

/**
 * Types for environment variables, error handlers, handlers, middleware handlers, and more.
 */
export type {
  Env,
  ErrorHandler,
  Handler,
  Awaitable,
  HandlerResult,
  MiddlewareHandler,
  Next,
  NotFoundResponse,
  NotFoundHandler,
  ValidationTargets,
  Input,
  Schema,
  ToSchema,
  TypedResponse,
} from './types'
/**
 * Types for context, context variable map, context renderer, and execution context.
 */
export { Context } from './context'
/**
 * Deferred response builder. Chain `.header()`, `.cookie()`, and `.status()` before returning it.
 */
export { Reply } from './reply'
export type { CookieOptions } from './utils/cookie'
export type { AnyReply } from './reply'
export type { ContextVariableMap, ContextRenderer, ExecutionContext } from './context'
/**
 * Type for LuceoRequest.
 */
export type { LuceoRequest } from './request'
/**
 * Types for inferring request and response types and client request options.
 */
export type { InferRequestType, InferResponseType, ClientRequestOptions } from './client'

/**
 * Luceo framework for building web applications.
 */
export { Luceo }
