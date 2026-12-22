import { composeHandlers, defineHandler, defineMiddleware } from '.'
import { Luceo } from '../../luceo'
import * as factory from '../factory'

describe('luceo/handler', () => {
  it('Should define a handler with middleware', async () => {
    const auth = defineMiddleware<{ Variables: { user: string } }>(async (c, next) => {
      c.set('user', 'u1')
      await next()
    })
    const app = new Luceo().get(
      '/',
      composeHandlers(
        auth,
        defineHandler((c) => ({ user: c.var.user }))
      )
    )
    expect(await (await app.request('/')).json()).toEqual({ user: 'u1' })
  })

  it('Should not be exported from luceo/factory', () => {
    expect(Object.keys(factory).sort()).toEqual(['Factory', 'createFactory', 'createMiddleware'])
  })
})
