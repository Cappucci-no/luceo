import { expectTypeOf } from 'vitest'

import type { CloudflareAccessContext, CloudflareAccessIdentity, ExecutionContext } from './context'
import { Context } from './context'

const makeResponseHeaderImmutable = (res: Response) => {
  Object.defineProperty(res, 'headers', {
    value: new Proxy(res.headers, {
      set(target, prop, value) {
        if (prop === 'set') {
          throw new TypeError('Cannot modify headers: Headers are immutable')
        }
        return Reflect.set(target, prop, value)
      },
      get(target, prop, receiver) {
        if (prop === 'set') {
          return function () {
            throw new TypeError('Cannot modify headers: Headers are immutable')
          }
        }
        const value = Reflect.get(target, prop)
        if (typeof value === 'function') {
          return Object.defineProperties(
            function (...args: unknown[]) {
              // @ts-expect-error: `this` context is intentionally dynamic for proxy method binding
              return Reflect.apply(value, this === receiver ? target : this, args)
            },
            {
              name: { value: value.name },
              length: { value: value.length },
            }
          )
        }
        return value
      },
    }),
    writable: false,
  })
  return res
}

describe('ExecutionContext', () => {
  it('types Cloudflare Access authentication information', () => {
    expectTypeOf<ExecutionContext['access']>().toEqualTypeOf<CloudflareAccessContext | undefined>()
    expectTypeOf<Awaited<ReturnType<CloudflareAccessContext['getIdentity']>>>().toEqualTypeOf<
      CloudflareAccessIdentity | undefined
    >()
    expectTypeOf<CloudflareAccessIdentity['email']>().toEqualTypeOf<string | undefined>()
  })
})

describe('Context', () => {
  const req = new Request('http://localhost/')

  let c: Context
  beforeEach(() => {
    c = new Context(req)
  })

  it('c.text()', async () => {
    const res = c.text('text in c').status(201).header('X-Custom', 'Message').toResponse()
    expect(res.status).toBe(201)
    expect(res.headers.get('Content-Type')).toMatch(/^text\/plain/)
    expect(await res.text()).toBe('text in c')
    expect(res.headers.get('X-Custom')).toBe('Message')
  })

  it('c.text().status()', async () => {
    const res = c.text('not found').status(404).toResponse()
    expect(res.status).toBe(404)
    expect(res.headers.get('Content-Type')).toMatch(/^text\/plain/)
    expect(await res.text()).toBe('not found')
  })

  it('c.json() - not JSON serializable', () => {
    expect(() => c.json(undefined).toResponse()).toThrow(
      new TypeError('Value is not JSON serializable')
    )
    expect(() => c.json(() => {}).toResponse()).toThrow(TypeError)
    expect(() => c.json(Symbol('s')).toResponse()).toThrow(TypeError)
    const res = c.json({ a: undefined, b: null }).toResponse()
    expect(res.status).toBe(200)
  })

  it('c.json()', async () => {
    const res = c.json({ message: 'Hello' }).status(201).header('X-Custom', 'Message').toResponse()
    expect(res.status).toBe(201)
    expect(res.headers.get('Content-Type')).toMatch('application/json')
    const text = await res.text()
    expect(text).toBe('{"message":"Hello"}')
    expect(res.headers.get('X-Custom')).toBe('Message')
  })

  it('c.html()', async () => {
    const res = c
      .html('<h1>Hello! Luceo!</h1>')
      .status(201)
      .header('X-Custom', 'Message')
      .toResponse()
    expect(res.status).toBe(201)
    expect(res.headers.get('Content-Type')).toMatch('text/html')
    expect(await res.text()).toBe('<h1>Hello! Luceo!</h1>')
    expect(res.headers.get('X-Custom')).toBe('Message')
  })

  it('c.html() with async', async () => {
    const resPromise = c.html(
      new Promise<string>((resolve) => setTimeout(() => resolve('<h1>Hello! Luceo!</h1>'), 0))
    )
    const res = (await resPromise).status(201).header('X-Custom', 'Message').toResponse()
    expect(res.status).toBe(201)
    expect(res.headers.get('Content-Type')).toMatch('text/html')
    expect(await res.text()).toBe('<h1>Hello! Luceo!</h1>')
    expect(res.headers.get('X-Custom')).toBe('Message')
  })

  it('c.redirect()', async () => {
    let res = c.redirect('/destination').toResponse()
    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('/destination')
    res = c.redirect('https://example.com/destination').toResponse()
    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('https://example.com/destination')
  })

  it('c.redirect() w/ URL', async () => {
    const res = c.redirect(new URL('/destination', 'https://example.com')).toResponse()
    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('https://example.com/destination')
  })

  it('c.redirect() w/ multibytes', async () => {
    const res = c.redirect('https://example.com/こんにちは')
    expect(res.toResponse().headers.get('Location')).toBe(
      'https://example.com/%E3%81%93%E3%82%93%E3%81%AB%E3%81%A1%E3%81%AF'
    )
  })

  const unchangedURLString = [
    'https://example.com/%hello', // invalid ASCII chars
    'https://example.com/%E3%81%93%E3%82%93%E3%81%AB%E3%81%A1%E3%81%AF?abc',
    'https://localhost/api?redirect_uri=https%3A%2F%2Fexample.com', // with ://
    'https://localhost/api?redirect_uri=https%3A%2F%2Fexample.com&scope=email%20profile', // with spaces and ://
  ]

  unchangedURLString.forEach((urlString) => {
    it(`c.redirect() w/ ${urlString}`, () => {
      const res = c.redirect(urlString)
      expect(res.toResponse().headers.get('Location')).toBe(urlString)
    })
  })

  it('c.body() - Blob', async () => {
    const res = c.body(new Blob(['Hi']))
    expect(await res.toResponse().text()).toBe('Hi')
  })

  it('c.body() - File', async () => {
    const res = c.body(new File(['Hi'], 'greeting.txt'))
    expect(await res.toResponse().text()).toBe('Hi')
  })

  it('c.res.headers.set()', async () => {
    c.res.headers.set('X-Foo', 'Bar')
    const res = c.body('Hi')
    const foo = res.toResponse().headers.get('X-Foo')
    expect(foo).toBe('Bar')
  })

  it('c.res.headers.set() - append', async () => {
    c.res.headers.set('X-Foo', 'Bar')
    c.res.headers.append('X-Foo', 'Buzz')
    const res = c.body('Hi')
    const foo = res.toResponse().headers.get('X-Foo')
    expect(foo).toBe('Bar, Buzz')
  })

  it('c.var with symbol key', () => {
    const sym = Symbol('key')
    expect(c.var[sym]).toBe(undefined)
    c.var[sym] = 'value'
    expect(c.var[sym]).toBe('value')
  })

  it('shares one prototype-free variable store only within the current request', () => {
    const variables = c.var
    expect(c.var).toBe(variables)
    expect(Object.getPrototypeOf(variables)).toBeNull()
    variables.__proto__ = 'ordinary value'
    expect(c.var.__proto__).toBe('ordinary value')
    expect(new Context(req).var.__proto__).toBeUndefined()
  })

  it('c.notFound()', async () => {
    const res = await c.notFound()
    expect(res.toResponse()).instanceOf(Response)
    expect(res.toResponse().status).toBe(404)
  })

  it('Should set headers if already this.#headers is created by `c.res.headers.set()`', async () => {
    c.res.headers.set('X-Foo', 'Bar')
    c.res.headers.append('X-Foo', 'Buzz')
    const res = c.body('Hi').header('X-Message', 'Hi')
    expect(res.toResponse().headers.get('X-Foo')).toBe('Bar, Buzz')
    expect(res.toResponse().headers.get('X-Message')).toBe('Hi')
  })

  it('c.res.headers.set() - append, c.html()', async () => {
    c.res.headers.append('X-Foo', 'Bar')
    const res = await c.html('<h1>This rendered fine</h1>')
    expect(res.toResponse().headers.get('content-type')).toMatch(/^text\/html/)
  })

  it('c.res.headers.set() - clear the header', async () => {
    c.res.headers.set('X-Foo', 'Bar')
    c.res.headers.delete('X-Foo')
    c.res.headers.set('X-Foo2', 'Bar')
    const res = c.body('Hi')
    expect(res.toResponse().headers.get('X-Foo')).toBe(null)
    c.res.headers.delete('X-Foo2')
    const res2 = c.body('Hi')
    expect(res2.toResponse().headers.get('X-Foo2')).toBe(null)
  })

  it('c.res.headers.set() - clear the header when append is true', async () => {
    c.res.headers.append('X-Foo', 'Bar')
    c.res.headers.delete('X-Foo')
    expect(c.res.headers.get('X-Foo')).toBe(null)
  })

  it('c.body() - multiple header', async () => {
    const res = c.body('Hi').header('X-Foo', 'Bar').header('X-Foo', 'Buzz', { append: true })
    const foo = res.toResponse().headers.get('X-Foo')
    expect(foo).toBe('Bar, Buzz')
  })

  it('c.body() - content-type cannot be overridden by the default response when append headers', async () => {
    c.res.headers.append('Vary', 'Accept-Encoding')
    c.res.headers.set('Content-Type', 'text/html')
    const res = c.body('<h1>Hi</h1>')
    expect(res.toResponse().headers.get('Content-Type')).toMatch('text/html')
  })

  it('c.body() - content-type can set explicitly via c.res.headers', async () => {
    c.res.headers.append('Vary', 'Accept-Encoding')
    c.res.headers.set('Content-Type', 'text/html')
    const res = c.body('<h1>Hi</h1>')
    expect(res.toResponse().headers.get('Content-Type')).toMatch('text/html')
  })

  it('c.body() - Different header settings require ensuring order', async () => {
    c.res.headers.append('Vary', 'Accept-Encoding')
    c.res.headers.set('Content-Type', 'image/png')
    c.res.headers.set('Content-Type', 'text/html')
    const res = c.body('<h1>Hi</h1>')
    expect(res.toResponse().headers.get('Content-Type')).toMatch('text/html')
  })

  it('c.body().status()', async () => {
    const res = c.body('Hi').status(201).toResponse()
    expect(res.status).toBe(201)
  })

  it('Complex pattern', async () => {
    const res = c.json({ luceo: 'great app' }).status(404)
    expect(res.toResponse().status).toBe(404)
    expect(res.toResponse().headers.get('Content-Type')).toMatch('application/json')
    const obj: { [key: string]: string } = await res.toResponse().json()
    expect(obj['luceo']).toBe('great app')
  })

  it('Has headers and status', async () => {
    c.res.headers.set('x-custom1', 'Message1')
    c.res.headers.set('x-custom2', 'Message2')
    const res = c.newResponse('this is body', {
      status: 201,
      headers: {
        'x-custom3': 'Message3',
        'x-custom2': 'Message2-Override',
      },
    })
    expect(res.headers.get('x-Custom1')).toBe('Message1')
    expect(res.headers.get('x-Custom2')).toBe('Message2-Override')
    expect(res.headers.get('x-Custom3')).toBe('Message3')
    expect(res.status).toBe(201)

    // res is already set.
    c.$commit(res)
    c.res.headers.set('X-Custom4', 'Message4')
    expect(c.res.headers.get('X-Custom4')).toBe('Message4')
    expect(c.res.statusCode).toBe(201)
    expect(await res.text()).toBe('this is body')
  })

  it('Honor status in a native response initializer', async () => {
    const res = c.newResponse('this is body', {
      status: 201,
      headers: {
        'x-custom3': 'Message3',
        'x-custom2': 'Message2-Override',
      },
    })
    expect(res.headers.get('x-Custom2')).toBe('Message2-Override')
    expect(res.headers.get('x-Custom3')).toBe('Message3')
    expect(res.status).toBe(201)
    expect(await res.text()).toBe('this is body')
  })

  it('Should append the previous headers to new Response', () => {
    c.res.headers.set('x-Custom1', 'Message1')
    const res2 = new Response('foo2', {
      headers: {
        'Content-Type': 'application/json',
      },
    })
    res2.headers.set('x-Custom2', 'Message2')
    c.$commit(res2)
    expect(c.res.headers.get('x-Custom1')).toBe('Message1')
    expect(c.res.headers.get('Content-Type')).toBe('application/json')
  })

  it('Should return 200 response', async () => {
    const res = c.text('Text').toResponse()
    expect(res.status).toBe(200)
  })

  it('Should return 204 response', async () => {
    const res = c.body(null).status(204).toResponse()
    expect(res.status).toBe(204)
    expect(await res.text()).toBe('')
  })

  it('Should be able read env', async () => {
    const req = new Request('http://localhost/')
    const key = 'a-secret-key'
    const ctx = new Context(req, {
      env: {
        API_KEY: key,
      },
    })
    expect(ctx.env.API_KEY).toBe(key)
  })

  it('set and set', async () => {
    const ctx = new Context(req)
    expect(ctx.var['k-foo']).toEqual(undefined)
    ctx.var['k-foo'] = 'v-foo'
    expect(ctx.var['k-foo']).toEqual('v-foo')
    expect(ctx.var['k-bar']).toEqual(undefined)
    ctx.var['k-bar'] = { k: 'v' }
    expect(ctx.var['k-bar']).toEqual({ k: 'v' })
  })

  it('has res object by default', async () => {
    c = new Context(req)
    c.res.headers.append('foo', 'bar')
    const res = c.text('foo')
    expect(res.toResponse().headers.get('foo')).not.toBeNull()
    expect(res.toResponse().headers.get('foo')).toBe('bar')
  })
})

describe('event and executionCtx', () => {
  const req = new Request('http://localhost/')

  it('Should return the event if accessing c.event', () => {
    const respondWith = vi.fn()
    const c = new Context(req, {
      // @ts-expect-error the type is not correct
      executionCtx: {
        respondWith: respondWith,
      },
    })
    expect(() => c.event).not.toThrowError()
    c.event.respondWith(new Response())
    expect(respondWith).toHaveBeenCalled()
  })

  it('Should throw an error if accessing c.event', () => {
    const c = new Context(req)
    expect(() => c.event).toThrowError()
  })

  it('Should return the executionCtx if accessing c.executionCtx', () => {
    const pathThroughOnException = vi.fn()
    const waitUntil = vi.fn()
    const c = new Context(req, {
      executionCtx: {
        passThroughOnException: pathThroughOnException,
        waitUntil: waitUntil,
        props: {},
      },
      env: {},
    })
    expect(() => c.executionCtx).not.toThrowError()
    c.executionCtx.passThroughOnException()
    expect(pathThroughOnException).toHaveBeenCalled()
    const asyncFunc = async () => {}
    c.executionCtx.waitUntil(asyncFunc())
    expect(waitUntil).toHaveBeenCalled()
  })

  it('Should throw an error if accessing c.executionCtx', () => {
    const c = new Context(req)
    expect(() => c.executionCtx).toThrowError()
  })
})

describe('Context header', () => {
  const req = new Request('http://localhost/')
  let c: Context
  beforeEach(() => {
    c = new Context(req)
  })

  it('Should return only one content-type value', async () => {
    c.res.headers.set('Content-Type', 'foo')
    const res = await c.html('foo')
    expect(res.toResponse().headers.get('Content-Type')).toBe('foo')
  })

  it('Should rewrite header values correctly', async () => {
    c.$commit(await c.html('foo'))
    const res = c.text('foo')
    expect(res.toResponse().headers.get('Content-Type')).toMatch(/^text\/plain/)
  })

  it('Should set header values if the #this.headers is set and the arg is ResponseInit', async () => {
    c.res.headers.set('foo', 'bar')
    const res = c.body('foo').header('Content-Type', 'text/plain')
    expect(res.toResponse().headers.get('foo')).toBe('bar')
  })

  it('merges previous cookies in order when committing native responses', () => {
    const cookies = ['foo=bar; Path=/', 'foo2=bar2; Path=/']
    const res = new Response(null)
    res.headers.append('set-cookie', cookies[0])
    res.headers.append('set-cookie', cookies[1])
    c.$commit(res)
    expect(c.res.headers.getSetCookie().length).toBe(2)

    // Re-assign
    const newCookies = ['foo3=bar3; Path=/']
    const newResponse = new Response(null)
    newResponse.headers.append('set-cookie', newCookies[0])
    c.$commit(newResponse)
    expect(c.res.headers.getSetCookie()).toEqual([...cookies, ...newCookies])
  })

  it('Should keep previous cookies in response headers', () => {
    c.res.headers.append('set-cookie', 'foo=bar; Path=/')
    c.res.headers.append('set-cookie', 'foo2=bar2; Path=/')
    const res = c.json({ message: 'Hello' })
    const cookies = res.toResponse().headers.getSetCookie()
    expect(cookies.includes('foo=bar; Path=/')).toBe(true)
    expect(cookies.includes('foo2=bar2; Path=/')).toBe(true)
  })

  it('keeps native set-cookie headers when replacing the body', () => {
    c.$commit(
      new Response(null, {
        headers: [
          ['set-cookie', 'a'],
          ['set-cookie', 'b'],
          ['set-cookie', 'c'],
        ],
      })
    )
    const res = c.text('Hi')
    expect(res.toResponse().headers.get('set-cookie')).toBe('a, b, c')
  })

  it('Should be able to overwrite a fetch response with a new response.', async () => {
    c.$commit(makeResponseHeaderImmutable(new Response('bar')))
    c.$commit(
      new Response('foo', {
        headers: {
          'X-Custom': 'Message',
        },
      })
    )
    expect(await c.res.toResponse().text()).toBe('foo')
    expect(c.res.headers.get('X-Custom')).toBe('Message')
  })

  it('keeps missing context headers when committing a fetch response', async () => {
    c.$commit(
      new Response('foo', {
        headers: {
          'X-Custom': 'Message',
        },
      })
    )
    c.$commit(makeResponseHeaderImmutable(new Response('bar')))
    expect(await c.res.toResponse().text()).toBe('bar')
    expect(c.res.headers.get('X-Custom')).toBe('Message')
  })

  it('Should be able to set headers if the context is finalized', async () => {
    c.$commit(makeResponseHeaderImmutable(new Response('bar')))
    expect(c.finalized).toBe(true)
    c.res.headers.set('X-Custom', 'Message')
    expect(c.res.headers.get('X-Custom')).toBe('Message')
  })

  it('Should be able to set headers after the response body is consumed', async () => {
    c.$commit(new Response('bar'))
    expect(await c.res.toResponse().text()).toBe('bar')
    c.res.headers.set('X-Custom', 'Message')
    c.text('alternative')
    expect(c.res.headers.get('X-Custom')).toBe('Message')
    expect(await c.res.toResponse().text()).toBe('alternative')
  })

  it('Should handle headers with array values correctly', async () => {
    c.res.headers.set('X-Array', 'value1')
    const res = c
      .json({ test: 'data' })
      .header('X-Array')
      .header('X-Array', 'new1')
      .header('X-Array', 'new2', { append: true })
    expect(res.toResponse().headers.get('X-Array')).toBe('new1, new2')
  })

  it('Should remove existing header when new value is empty array', async () => {
    c.res.headers.set('X-Test', 'existing')
    const res = c.json({ test: 'data' }).header('X-Test')
    expect(res.toResponse().headers.get('X-Test')).toBeNull()
  })

  it('Should override the default Content-Type even if the header name casing differs', async () => {
    const res = c
      .json({ type: 'urn:example:error' })
      .status(400)
      .header('content-type', 'application/problem+json')
    expect(res.toResponse().headers.get('Content-Type')).toBe('application/problem+json')
  })

  it('Should apply the last value when header names differ only in casing', async () => {
    const res = c.body('foo').header('X-Custom', 'first').header('x-custom', 'second')
    expect(res.toResponse().headers.get('X-Custom')).toBe('second')
  })
})

describe('Native response metadata and reply content types', () => {
  const req = new Request('http://localhost/')
  let c: Context
  beforeEach(() => {
    c = new Context(req)
  })

  it('c.json()', async () => {
    const originalResponse = new Response('Unauthorized', {
      headers: {
        'content-type': 'text/plain',
        'x-custom': 'custom message',
      },
      status: 401,
    })
    c.$commit(originalResponse)
    const res = c
      .json({
        message: 'Unauthorized',
      })
      .status(401)
    expect(res.toResponse().status).toBe(401)
    expect(res.toResponse().headers.get('content-type')).toMatch(/^application\/json/)
    expect(res.toResponse().headers.get('x-custom')).toBe('custom message')
    expect(await res.toResponse().json()).toEqual({
      message: 'Unauthorized',
    })
  })

  it('c.body()', async () => {
    const originalResponse = new Response('<h1>Hello</h1>', {
      headers: {
        'content-type': 'text/html',
      },
    })
    const res = c.newResponse('<h2>Hello</h2>', originalResponse)
    expect(res.headers.get('content-type')).toMatch(/^text\/html/)
    expect(await res.text()).toBe('<h2>Hello</h2>')
  })

  it('c.body() should retain context cookies from context and original response', async () => {
    c.res.headers.append('set-cookie', 'context=1; Path=/')
    c.res.headers.append('set-cookie', 'context=2; Path=/')

    const originalResponse = new Response('', {
      headers: {
        'set-cookie': 'response=1; Path=/',
      },
    })
    const res = c.newResponse('', originalResponse)
    const cookies = res.headers.getSetCookie()
    expect(cookies.includes('context=1; Path=/')).toBe(true)
    expect(cookies.includes('context=2; Path=/')).toBe(true)
    expect(cookies.includes('response=1; Path=/')).toBe(true)
  })

  it('c.text()', async () => {
    const originalResponse = new Response(JSON.stringify({ foo: 'bar' }))
    c.$commit(originalResponse)
    const res = c.text('foo')
    expect(res.toResponse().headers.get('content-type')).toMatch(/^text\/plain/)
    expect(await res.toResponse().text()).toBe('foo')
  })

  it('c.html()', async () => {
    const originalResponse = new Response('foo')
    c.$commit(originalResponse)
    const res = c.html('<h1>foo</h1>')
    expect(res.toResponse().headers.get('content-type')).toMatch(/^text\/html/)
    expect(await res.toResponse().text()).toBe('<h1>foo</h1>')
  })
})

declare module './context' {
  interface ContextRenderer {
    (
      content: string | Promise<string>,
      head: { title: string }
    ): import('./response').AnyResponse | Promise<import('./response').AnyResponse>
  }
}

describe('c.render', () => {
  const req = new Request('http://localhost/')
  let c: Context
  beforeEach(() => {
    c = new Context(req)
  })

  it('Should return a Response from the default renderer', async () => {
    c.res.headers.set('foo', 'bar')
    const res = (await c.render('<h1>content</h1>', { title: 'dummy ' })).toResponse()
    expect(res.headers.get('foo')).toBe('bar')
    expect(await res.text()).toBe('<h1>content</h1>')
  })

  it('Should return a Response from the custom renderer', async () => {
    c.setRenderer((content, head) => {
      return c.html(`<html><head>${head.title}</head><body>${content}</body></html>`)
    })
    c.res.headers.set('foo', 'bar')
    const res = (await c.render('<h1>content</h1>', { title: 'title' })).toResponse()
    expect(res.headers.get('foo')).toBe('bar')
    expect(await res.text()).toBe('<html><head>title</head><body><h1>content</h1></body></html>')
  })
})
