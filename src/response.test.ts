import { describe, expect, it } from 'vitest'

import { Context } from './context'
import { Luceo } from './luceo'
import { LuceoResponse, isLuceoResponse } from './response'
import type { AnyResponse } from './response'

describe('LuceoResponse', () => {
  it('mutates one response object through every metadata and factory method', async () => {
    const c = new Context(new Request('http://localhost/'))
    expect(isLuceoResponse(c.res)).toBe(true)

    const response = c.text('created').status(201).header('X-Trace', 'first')
    expect(c.res).toBe(response)
    expect(c.text('created')).toBe(response)
    expect(c.header('X-Trace', ' second ', { append: true })).toBe(response)
    expect(c.header('x-trace', 'last')).toBe(response)
    expect(c.header('X-Removed', 'gone').header('X-Removed')).toBe(response)
    expect(c.cookie('theme', 'dark').cookie('theme', 'light')).toBe(response)

    const native = response.toResponse()
    expect(native.status).toBe(201)
    expect(native.headers.get('x-trace')).toBe('last')
    expect(native.headers.get('x-removed')).toBeNull()
    expect(native.headers.get('content-type')).toBe('text/plain;charset=UTF-8')
    expect(native.headers.getSetCookie()).toEqual(['theme=dark; Path=/', 'theme=light; Path=/'])
    expect(await native.text()).toBe('created')
  })

  it('shares state between a Context and the response returned by a factory', async () => {
    const c = new Context(new Request('http://localhost/'))
    const created = c.json({ created: true }).status(201)
    expect(c.text('updated').status(202)).toBe(created)
    created.header('X-Final', 'yes')
    const native = c.$toResponse()
    expect(native.status).toBe(202)
    expect(native.headers.get('x-final')).toBe('yes')
    expect(native.headers.get('content-type')).toBe('text/plain;charset=UTF-8')
    expect(await native.text()).toBe('updated')
  })

  it('lets outer middleware observe and conditionally decorate the final response', async () => {
    const app = new Luceo()
    app.use('*', async (c, next) => {
      await next()
      if (c.res.statusCode >= 500) {
        const contentType = c.res.headers.get('content-type')
        c.res.header('X-Observed-Status', String(c.res.statusCode))
        c.res.header('X-Observed-Type', contentType ?? '')
      }
    })
    app.get('/failed', (c) => c.json({ error: 'failed' }).status(503))
    app.get('/ok', (c) => c.text('ok'))

    const failure = await app.request('/failed')
    expect(failure.status).toBe(503)
    expect(failure.headers.get('X-Observed-Status')).toBe('503')
    expect(failure.headers.get('X-Observed-Type')).toBe('application/json')
    expect(await failure.json()).toEqual({ error: 'failed' })

    const ok = await app.request('/ok')
    expect(ok.status).toBe(200)
    expect(ok.headers.get('X-Observed-Status')).toBeNull()
    expect(ok.headers.get('X-Observed-Type')).toBeNull()
    expect(await ok.text()).toBe('ok')
  })

  it('supports options-style append and header deletion', async () => {
    const c = new Context(new Request('http://localhost/'))
    const response = c.body('body')
    response.header('X-Tag', 'a').header('X-Tag', 'b', { append: true })
    const headers = response.toResponse().headers
    expect(headers.get('x-tag')).toBe('a, b')
    response.header('x-tag', undefined)
    expect(response.toResponse().headers.get('x-tag')).toBeNull()
    expect(await response.toResponse().text()).toBe('body')
  })

  it('sets and expires cookies on the same object with the same options', () => {
    const c = new Context(new Request('http://localhost/'))
    const response = c.text('cookies')
    response.cookie('session', 'abc', {
      path: '/app',
      secure: true,
      httpOnly: true,
      sameSite: 'Strict',
      maxAge: 3600,
    })
    response.cookie('session')
    const setCookies = response.toResponse().headers.getSetCookie()
    expect(setCookies).toHaveLength(2)
    expect(setCookies[0]).toContain(
      'session=abc; Max-Age=3600; Path=/app; HttpOnly; Secure; SameSite=Strict'
    )
    expect(setCookies[1]).toBe('session=; Max-Age=0; Path=/')
    expect(response.cookie('preference', 'compact').toResponse()).toBeInstanceOf(Response)
    expect(c.cookie('from-context')).toBe(response)
  })

  it('returns typed views of the same response for every representation', async () => {
    const c = new Context(new Request('http://localhost/'))
    const response = c.text('start')
    const body = response.body(new Uint8Array([1, 2]))
    expect(body).toBe(response)
    const json = body.json({ status: 'ok' })
    expect(json).toBe(response)
    expect(json.toResponse().headers.get('content-type')).toBe('application/json')
    expect(await json.toResponse().json()).toEqual({ status: 'ok' })
    const text = json.text('plain')
    expect(text).toBe(response)
    expect(text.toResponse().headers.get('content-type')).toBe('text/plain;charset=UTF-8')
    const xml = text.xml('<ok/>')
    expect(xml).toBe(response)
    expect(xml.toResponse().headers.get('content-type')).toBe('application/xml; charset=UTF-8')
    const download = xml.download('file-body', "a'b.txt")
    expect(download).toBe(response)
    expect(download.toResponse().headers.get('content-disposition')).toBe(
      "attachment; filename*=UTF-8''a%27b.txt"
    )
  })

  it('keeps html and resolved async html on the same object', async () => {
    const c = new Context(new Request('http://localhost/'))
    const response = c.text('start')
    const html = response.html('<h1>hello</h1>')
    expect(html).toBe(response)
    const native = html.toResponse()
    expect(native.headers.get('content-type')).toBe('text/html; charset=UTF-8')
    expect(await native.text()).toBe('<h1>hello</h1>')

    const pending = response.html(Promise.resolve('<strong>late</strong>'))
    expect(response.text('replaced').toResponse().status).toBe(200)
    expect(await pending).toBe(response)
    expect(await response.toResponse().text()).toBe('replaced')
  })

  it('redirects, changes redirect status, and rejects invalid redirect states', () => {
    const c = new Context(new Request('http://localhost/'))
    const response = c.redirect('/中文')
    expect(response.toResponse().status).toBe(302)
    expect(response.toResponse().headers.get('location')).toBe('/%E4%B8%AD%E6%96%87')
    expect(response.status(307)).toBe(response)
    expect(response.toResponse().status).toBe(307)
    expect(() => response.status(200 as never)).toThrow(RangeError)
    expect(response.toResponse().status).toBe(307)
  })

  it('supports empty responses and lazy JSON serialization errors at the boundary', async () => {
    const c = new Context(new Request('http://localhost/'))
    const response = c.json({ value: 1 })
    const before = response.toResponse()
    response.json(undefined).status(200)
    expect(() => response.toResponse()).toThrow(TypeError)
    expect(await before.json()).toEqual({ value: 1 })

    const empty = response.noContent()
    expect(empty).toBe(response)
    const native = empty.toResponse()
    expect(native.status).toBe(204)
    expect(await native.text()).toBe('')
  })

  it('drops automatic representation headers when repurposed for an empty or error response', async () => {
    const c = new Context(new Request('http://localhost/'))
    c.json({ old: true }).toResponse()
    const empty = c.noContent().toResponse()
    expect(empty.status).toBe(204)
    expect(empty.headers.get('content-type')).toBeNull()

    const partial = c.json({ partial: true }).toResponse()
    expect(partial.status).toBe(200)
    expect(partial.headers.get('content-type')).toBe('application/json')
    c.header('X-Keep', 'yes')
    await c.$handleError(new Error('render failed'), (_, context) =>
      context.html('<h1>Recovered</h1>')
    )
    const recovered = c.$toResponse()
    expect(recovered.headers.get('content-type')).toBe('text/html; charset=UTF-8')
    expect(recovered.headers.get('x-keep')).toBe('yes')
    expect(await recovered.text()).toBe('<h1>Recovered</h1>')
  })

  it('updates headers on an already consumed native projection without creating another reader', async () => {
    const c = new Context(new Request('http://localhost/'))
    const native = c.text('consumed').toResponse()
    expect(await native.text()).toBe('consumed')
    expect(native.bodyUsed).toBe(true)

    c.header('X-After-Read', 'kept')
    c.cookie('after-read', 'yes')
    expect(c.$toResponse()).toBe(native)
    expect(native.headers.get('x-after-read')).toBe('kept')
    expect(native.headers.getSetCookie()).toEqual(['after-read=yes; Path=/'])
  })

  it('wraps native responses without reading their streams', async () => {
    let pulled = 0
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1
        controller.enqueue(new TextEncoder().encode('streamed'))
        controller.close()
      },
    })
    const native = new Response(stream, {
      status: 201,
      statusText: 'Created upstream',
      headers: [
        ['content-type', 'application/octet-stream'],
        ['set-cookie', 'a=1; Path=/'],
        ['set-cookie', 'b=2; Path=/'],
      ],
    })
    const adapted = LuceoResponse.fromResponse(native)
    expect(isLuceoResponse(adapted)).toBe(true)
    expect(pulled).toBe(0)
    expect(adapted.statusCode).toBe(201)
    expect(adapted.headers.getSetCookie()).toHaveLength(2)
    adapted.header('x-middleware', 'seen').cookie('c', '3')
    expect(pulled).toBe(0)
    const out = adapted.toResponse()
    expect(out.status).toBe(201)
    expect(out.statusText).toBe('Created upstream')
    expect(out.headers.get('x-middleware')).toBe('seen')
    expect(out.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/', 'c=3; Path=/'])
    expect(await out.text()).toBe('streamed')
    expect(pulled).toBeGreaterThan(0)
  })

  it('resets every field when reusing a response for another attempt', () => {
    const c = new Context(new Request('http://localhost/'))
    const response = c.redirect('/old').cookie('old', '1')
    const reset = response.clear()
    expect(reset).toBe(response)
    expect(reset).toBe(c.body(null))
    expect(reset.statusCode).toBe(200)
    expect(reset.headers.has('location')).toBe(false)
    expect(reset.headers.has('set-cookie')).toBe(false)
  })
})

describe('response types', () => {
  it('preserves metadata through mutable calls and rejects removed methods', () => {
    const c = new Context(new Request('http://localhost/'))
    const response = c.json({ ok: true })
    const jsonData: { ok: boolean } = response._data
    const jsonStatus: 200 = response._status
    const jsonFormat: 'json' = response._format
    void jsonData
    void jsonStatus
    void jsonFormat
    const created = response.status(201)
    const createdData: { ok: boolean } = created._data
    const createdStatus: 201 = created._status
    const createdFormat: 'json' = created._format
    void createdData
    void createdStatus
    void createdFormat
    const chained = created.header('X-Test', '1').cookie('a', 'b')
    const chainedStatus: 201 = chained._status
    const chainedData: { ok: boolean } = chained._data
    void chainedStatus
    void chainedData
    const plain = c.text('hello').status(202).header('X-Test', '1')
    const plainData: string = plain._data
    const plainStatus: 202 = plain._status
    const plainFormat: 'text' = plain._format
    void plainData
    void plainStatus
    void plainFormat

    // @ts-expect-error the data is not a number
    const wrongData: number = response._data
    // @ts-expect-error the status is the literal 200
    const wrongStatus: 201 = response._status
    void wrongData
    void wrongStatus
    response.cookie('a', 'b')
    response.cookie('a')
    const removedMethods = () => {
      // @ts-expect-error status is a method, not the numeric native property
      const status: number = response.status
      void status
      // @ts-expect-error deleteCookie is expressed by cookie(name) without a value
      response.deleteCookie('a')
      // @ts-expect-error append is expressed by header(name, value, { append: true })
      response.append('x', 'y')
      // @ts-expect-error cookie requires a name
      response.cookie()
      // @ts-expect-error body responses do not accept contentless statuses
      response.body('body').status(204)
      // @ts-expect-error header options do not include response status
      response.header('x', 'y', { status: 201 })
    }
    expect(removedMethods).toBeTypeOf('function')
  })

  it('keeps async html distinguishable from synchronous html', () => {
    const c = new Context(new Request('http://localhost/'))
    expectTypeOf(c.res).toEqualTypeOf<AnyResponse>()
    expectTypeOf(c.html('<p>ok</p>')).toEqualTypeOf<LuceoResponse<string, 200, 'html'>>()
    expectTypeOf(c.html(Promise.resolve('<p>ok</p>'))).toEqualTypeOf<
      Promise<LuceoResponse<string, 200, 'html'>>
    >()
  })

  it('supports response inheritance through AnyResponse only as a runtime widening', () => {
    const response: AnyResponse = new LuceoResponse()
    const text = response.text('ok')
    expectTypeOf(text).toEqualTypeOf<LuceoResponse<'ok', 200, 'text'>>()
  })
})
