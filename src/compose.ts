import type { Context } from './context'
import { isReply } from './reply'
import type { Env, ErrorHandler, Next, NotFoundHandler } from './types'

export const toError = (err: unknown): Error =>
  err instanceof Error ? err : new Error(typeof err === 'string' ? err : undefined, { cause: err })

/**
 * Marks a throw from an error handler so enclosing middleware does not handle it
 * as a second, independent failure.
 *
 * @internal
 */
export class ErrorHandlerFailure {
  constructor(readonly thrown: unknown) {}
}

export const isErrorHandlerFailure = (value: unknown): value is ErrorHandlerFailure =>
  value instanceof ErrorHandlerFailure

/**
 * Compose middleware functions into a single function based on `koa-compose` package.
 *
 * @template E - The environment type.
 *
 * @param {[[Function, unknown], unknown][] | [[Function]][]} middleware - An array of middleware functions and their corresponding parameters.
 * @param {ErrorHandler<E>} [onError] - An optional error handler function.
 * @param {NotFoundHandler<E>} [onNotFound] - An optional not-found handler function.
 *
 * @returns {(context: Context, next?: Next) => Promise<Context>} - A composed middleware function.
 */
export const compose = <E extends Env = Env>(
  middleware: [[Function, unknown], unknown][] | [[Function]][],
  onError?: ErrorHandler<E>,
  onNotFound?: NotFoundHandler<E>
): ((context: Context, next?: Next) => Promise<Context>) => {
  return (context, next) => {
    let index = -1

    return dispatch(0).then(() => context)

    async function dispatch(i: number): Promise<void> {
      if (i <= index) {
        throw new Error('next() called multiple times')
      }
      index = i

      let handler

      if (middleware[i]) {
        handler = middleware[i][0][0]
        context.req.routeIndex = i
      } else {
        handler = (i === middleware.length && next) || undefined
      }

      if (handler) {
        try {
          const res = await handler(context, () => {
            const routeIndex = context.req.routeIndex
            return dispatch(i + 1).finally(() => (context.req.routeIndex = routeIndex))
          })
          const isResponseLike =
            res instanceof Response ||
            isReply(res) ||
            (typeof res === 'object' && res !== null && 'status' in res && 'headers' in res)
          if (context.finalized === false && isResponseLike) {
            await context.respond(res as Response)
          }
        } catch (err) {
          if (onError && !isErrorHandlerFailure(err)) {
            await context.handleError(err, onError)
          } else {
            throw err
          }
        }
      } else if (context.finalized === false && onNotFound) {
        await context.respond(await onNotFound(context))
      }
    }
  }
}
