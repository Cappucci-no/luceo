/**
 * @module
 * The preset that uses `PatternRouter`.
 */

import { LuceoBase } from '../luceo-base'
import type { LuceoOptions } from '../luceo-base'
import { PatternRouter } from '../router/pattern-router'
import type { BlankEnv, BlankSchema, Env, Schema } from '../types'

export class Luceo<
  E extends Env = BlankEnv,
  S extends Schema = BlankSchema,
  BasePath extends string = '/',
> extends LuceoBase<E, S, BasePath> {
  constructor(options: LuceoOptions<E> = {}) {
    super(options)
    this.router = new PatternRouter()
  }
}
