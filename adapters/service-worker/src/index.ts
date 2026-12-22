/**
 * Service Worker Adapter for Luceo.
 * @module
 */
import type { Luceo } from 'luceo'
import type { Env, Schema } from 'luceo/types'
import { handle } from './handler'
import type { HandleOptions } from './handler'

/**
 * Registers a Luceo app to handle fetch events in a service worker.
 * This sets up `addEventListener('fetch', handle(app, options))` for the provided app.
 *
 * @param app - The Luceo application instance
 * @param options - Options for handling requests (fetch defaults to undefined)
 * @example
 * ```ts
 * import { Luceo } from 'luceo'
 * import { fire } from './index'
 *
 * const app = new Luceo()
 *
 * app.get('/', (c) => c.text('Hi'))
 *
 * fire(app)
 * ```
 */
const fire = <E extends Env, S extends Schema, BasePath extends string>(
  app: Luceo<E, S, BasePath>,
  options?: HandleOptions
): void => {
  // @ts-expect-error addEventListener is not typed well in ServiceWorker-like contexts, see: https://github.com/microsoft/TypeScript/issues/14877
  addEventListener('fetch', handle(app, options))
}

export { handle, fire }
