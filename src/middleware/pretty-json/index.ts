/**
 * @module
 * Pretty JSON Middleware for Luceo.
 */

import type { MiddlewareHandler } from '../../types'

interface PrettyOptions {
  /**
   * Number of spaces for indentation.
   * @default 2
   */
  space?: number

  /**
   * Query conditions for when to Pretty.
   * @default 'pretty'
   */
  query?: string

  /**
   * Force prettification of JSON responses regardless of query parameters.
   * @default false
   */
  force?: boolean
}

const jsonContentTypeRegex = /^application\/(?:[a-z0-9._-]+\+)?json(?=$|[;\s])/i

/**
 * Pretty JSON Middleware for Luceo.
 *
 * @param options - The options for the pretty JSON middleware.
 * @returns {MiddlewareHandler} The middleware handler function.
 *
 * @example
 * ```ts
 * const app = new Luceo()
 *
 * app.use(prettyJSON()) // With options: prettyJSON({ space: 4 })
 * app.get('/', (c) => {
 *   return c.json({ message: 'Luceo!' })
 * })
 * ```
 */
export const prettyJSON = (options?: PrettyOptions): MiddlewareHandler => {
  const targetQuery = options?.query ?? 'pretty'
  return async function prettyJSON(c, next) {
    const queryValue = c.req.query(targetQuery)
    const pretty = options?.force || queryValue !== undefined
    await next()
    const contentType = c.res.headers.get('Content-Type')
    if (pretty && contentType && jsonContentTypeRegex.test(contentType)) {
      // Read from a clone so that the response is kept intact when the body is not parseable as JSON
      let obj: unknown
      try {
        obj = await c.res.toResponse().clone().json()
      } catch {
        // e.g. an empty 204 response or a body that is not valid JSON
        return
      }
      const original = c.res.toResponse()
      await original.body?.cancel()
      c.$commit(new Response(JSON.stringify(obj, null, options?.space ?? 2), original))
      // The length of the body has changed, so remove the stale Content-Length
      c.res.headers.delete('Content-Length')
    }
  }
}
