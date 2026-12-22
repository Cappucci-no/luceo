import { PatternRouter } from '../../../src/router/pattern-router/index.ts'
import { RegExpRouter } from '../../../src/router/reg-exp-router/index.ts'
import { TrieRouter } from '../../../src/router/trie-router/index.ts'
import type { Router } from '../../../src/router.ts'
import type { RouterInterface } from './tool.mts'
import { routes, handler } from './tool.mts'

const createLuceoRouter = (name: string, router: Router<unknown>): RouterInterface => {
  for (const route of routes) {
    router.add(route.method, route.path, handler)
  }
  return {
    name: `Luceo ${name}`,
    match: (route) => {
      router.match(route.method, route.path)
    },
  }
}

export const regExpRouter = createLuceoRouter('RegExpRouter', new RegExpRouter())
export const trieRouter = createLuceoRouter('TrieRouter', new TrieRouter())
export const patternRouter = createLuceoRouter('PatternRouter', new PatternRouter())
