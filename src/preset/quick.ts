/**
 * @module
 * The preset that uses `LinearRouter`.
 */

import { LuceoBase } from '../luceo-base'
import type { LuceoOptions } from '../luceo-base'
import { LinearRouter } from '../router/linear-router'
import { SmartRouter } from '../router/smart-router'
import { TrieRouter } from '../router/trie-router'
import type { BlankEnv, BlankSchema, Env, Schema } from '../types'

export class Luceo<
  E extends Env = BlankEnv,
  S extends Schema = BlankSchema,
  BasePath extends string = '/',
> extends LuceoBase<E, S, BasePath> {
  constructor(options: LuceoOptions<E> = {}) {
    super(options)
    this.router = new SmartRouter({
      routers: [new LinearRouter(), new TrieRouter()],
    })
  }
}
