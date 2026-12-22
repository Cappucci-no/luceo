import type { Env, HandlerResponse, Input, MiddlewareHandler } from '../../types'

/**
 * `defineMiddleware()` defines a middleware with the types.
 *
 * @see {@link https://github.com/honojs/hono/tree/main/docs/helpers/factory#definemiddleware}
 *
 * @example
 * ```ts
 * const auth = defineMiddleware<{ Variables: { user: User } }>(async (c, next) => {
 *   c.set('user', await getUser(c))
 *   await next()
 * })
 * ```
 */
type DefinedMiddlewareResponse<R extends HandlerResponse<unknown> | void> = [R] extends [void]
  ? Response
  : Extract<R, HandlerResponse<unknown>>

export const defineMiddleware = <
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  E extends Env = any,
  P extends string = string,
  I extends Input = {},
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  R extends HandlerResponse<any> | void = void,
>(
  middleware: MiddlewareHandler<E, P, I, DefinedMiddlewareResponse<R>>
): MiddlewareHandler<E, P, I, DefinedMiddlewareResponse<R>> => middleware
