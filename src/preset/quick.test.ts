import { getRouterName } from '../helper/dev'
import { Luceo } from './quick'

describe('luceo/quick preset', () => {
  it('Should have SmartRouter + LinearRouter', async () => {
    const app = new Luceo()
    expect(getRouterName(app)).toBe('SmartRouter + LinearRouter')
  })
})

describe('Generics for Bindings and Variables', () => {
  interface CloudflareBindings {
    MY_VARIABLE: string
  }

  it('Should not throw type errors', () => {
    // @ts-expect-error Bindings should extend object
    new Luceo<{
      Bindings: number
    }>()

    const appWithInterface = new Luceo<{
      Bindings: CloudflareBindings
    }>()

    appWithInterface.get('/', (c) => {
      expectTypeOf(c.env.MY_VARIABLE).toMatchTypeOf<string>()
      return c.text('/')
    })

    const appWithType = new Luceo<{
      Bindings: {
        foo: string
      }
    }>()

    appWithType.get('/', (c) => {
      expectTypeOf(c.env.foo).toMatchTypeOf<string>()
      return c.text('Hello Luceo!')
    })
  })
})
