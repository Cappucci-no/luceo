import { LuceoBase } from './luceo-base'
import type { LuceoOptions } from './luceo-base'
import { RegExpRouter } from './router/reg-exp-router'
import { SmartRouter } from './router/smart-router'
import { TrieRouter } from './router/trie-router'
import type { BlankEnv, BlankSchema, Env, Schema } from './types'

/**
 * The Luceo class extends the functionality of the LuceoBase class.
 * It sets up routing and allows for custom options to be passed.
 *
 * @template E - The environment type.
 * @template S - The schema type.
 * @template BasePath - The base path type.
 */
export class Luceo<
  E extends Env = BlankEnv,
  S extends Schema = BlankSchema,
  BasePath extends string = '/',
> extends LuceoBase<E, S, BasePath> {
  /**
   * Creates an instance of the Luceo class.
   *
   * @param options - Optional configuration options for the Luceo instance.
   */
  constructor(options: LuceoOptions<E> = {}) {
    super(options)
    this.router =
      options.router ??
      new SmartRouter({
        routers: [new RegExpRouter(), new TrieRouter()],
      })
  }
}
