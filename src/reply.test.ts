import { expectTypeOf, vi } from 'vitest'

import { hc } from './client'
import type { InferResponseType } from './client'
import { Context } from './context'
import { HTTPException } from './http-exception'
import { Luceo, Reply } from './index'
import { validator } from './validator'

type ReplyMeta<R> = R extends Reply<unknown, infer S, infer F> ? [S, F] : never

describe('Reply', () => {
  it('creates no native response until the reply is materialized', () => {
    const c = new Context(new Request('http://localhost/'))
    const NativeResponse = globalThis.Response
    let count = 0
    vi.stubGlobal(
      'Response',
      class extends NativeResponse {
        constructor(body?: BodyInit | null, init?: ResponseInit) {
          super(body, init)
          count++
        }
      }
    )
    try {
      const reply = c.json({ ok: true }).status(201).header('X-Trace', '1')
      expect(count).toBe(0)
      expect(reply.toResponse().status).toBe(201)
      expect(count).toBe(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('isolates redirect and per-reply headers from siblings and the context', () => {
    const c = new Context(new Request('http://localhost/'))
    c.res.headers.set('X-Trace', 'original')
    const redirect = c.redirect('/login')
    const json = c.json({}).status(201).header('X-Trace', 'override')
    const text = c.text('ok')
    expect(redirect.toResponse().headers.get('Location')).toBe('/login')
    expect(json.toResponse().headers.has('Location')).toBe(false)
    expect(json.toResponse().headers.get('X-Trace')).toBe('override')
    expect(text.toResponse().headers.get('X-Trace')).toBe('original')
    expect(c.res.headers.has('Location')).toBe(false)
  })

  it('keeps a custom not-found reply deferred until dispatch', async () => {
    const request = new Request('http://localhost/')
    const c = new Context(request, {
      env: {},
      notFoundHandler: async (c) => c.text('missing').status(404),
    })
    const missing = await c.notFound()
    expect(missing).toBeInstanceOf(Reply)
    c.res = missing
    expect(c.res.status).toBe(404)
    expect(await c.res.text()).toBe('missing')
    expect((await new Context(request).notFound()).status).toBe(404)
  })

  it('chains status and headers without changing earlier replies', async () => {
    const c = new Context(new Request('http://localhost/'))
    const original = c.json({ ok: true } as const).header('X-Origin', 'yes')
    const created = original.status(201)
    const final = created.header('X-Trace', 'abc').header('X-Mode', 'created')

    expect(original).toBeInstanceOf(Reply)
    expect(created).toBeInstanceOf(Reply)
    expect(final).toBeInstanceOf(Reply)
    expect(final).not.toBe(original)
    expect(final).not.toBe(created)
    expect(original.toResponse().status).toBe(200)
    expect(created.toResponse().status).toBe(201)
    expect(created.toResponse().headers.get('X-Trace')).toBeNull()
    expect(created.toResponse().headers.get('X-Mode')).toBeNull()
    expect(original.toResponse().headers.get('X-Origin')).toBe('yes')

    const response = final.toResponse()
    expect(response).toBeInstanceOf(Response)
    expect(response.status).toBe(201)
    expect(response.headers.get('X-Origin')).toBe('yes')
    expect(response.headers.get('X-Trace')).toBe('abc')
    expect(response.headers.get('X-Mode')).toBe('created')
    expect(response.headers.get('Content-Type')).toMatch(/^application\/json/)
    expect(await response.json()).toEqual({ ok: true })
    expect(c.res).not.toBe(response)
  })

  it('sets, overrides, appends, and deletes headers through the chain', async () => {
    const c = new Context(new Request('http://localhost/'))
    const reply = c
      .text('hello')
      .status(201)
      .header('X-One', 'base')
      .header('X-Remove', 'base')
      .header('X-One', 'changed')
      .header('X-Many', 'a')
      .header('X-Many', 'a', { append: true })
      .header('X-Remove')
      .status(202)

    const response = reply.toResponse()
    expect(response.status).toBe(202)
    expect(response.headers.get('X-One')).toBe('changed')
    expect(response.headers.get('X-Many')).toBe('a, a')
    expect(response.headers.has('X-Remove')).toBe(false)
    expect(response.headers.get('Content-Type')).toMatch(/^text\/plain/)
    expect(await response.text()).toBe('hello')
  })

  it('keeps independently materialized immutable reply branches', async () => {
    const c = new Context(new Request('http://localhost/'))
    const base = c.json({ ok: true } as const)
    const created = base.status(201).header('Location', '/users/1')
    const other = base
      .status(202)
      .header('Set-Cookie', 'a=1; Path=/', { append: true })
      .header('Set-Cookie', 'b=2; Path=/', { append: true })

    expect(base.toResponse().headers.get('Location')).toBeNull()
    expect(base.toResponse().headers.getSetCookie()).toEqual([])
    expect(created.toResponse().headers.get('Location')).toBe('/users/1')
    expect(other.toResponse().headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/'])

    const copied = created.status(202)
    const later = created.header('X-Later', 'yes')
    expect(copied.toResponse().headers.get('Location')).toBe('/users/1')
    expect(copied.toResponse().headers.get('X-Later')).toBeNull()
    expect(created.toResponse().headers.get('X-Later')).toBeNull()
    expect(later.toResponse().headers.get('X-Later')).toBe('yes')
    expect(later.toResponse().headers.get('Location')).toBe('/users/1')
    expect(created.toResponse()).not.toBe(created.toResponse())
    expect(await base.toResponse().json()).toEqual({ ok: true })

    const customType = c.json({ ok: true }).header('Content-Type', 'application/vnd.api+json')
    expect(customType.toResponse().headers.get('Content-Type')).toBe('application/vnd.api+json')
  })

  it('serializes cookies through Reply without merging equal Set-Cookie values', () => {
    const c = new Context(new Request('http://localhost/'))
    const response = c
      .text('ok')
      .cookie('session', 'abc', { httpOnly: true, secure: true, sameSite: 'Lax' })
      .cookie('theme', 'dark')
      .cookie('theme', 'dark')
      .cookie('session')
      .toResponse()
    const cookies = response.headers.getSetCookie()
    expect(cookies).toHaveLength(4)
    expect(cookies[0]).toBe('session=abc; Path=/; HttpOnly; Secure; SameSite=Lax')
    expect(cookies[1]).toBe('theme=dark; Path=/')
    expect(cookies[2]).toBe('theme=dark; Path=/')
    expect(cookies[3]).toBe('session=; Max-Age=0; Path=/')
  })

  it('does not mutate replies or their cookies when deriving a header branch', () => {
    const c = new Context(new Request('http://localhost/'))
    const base = c.text('ok').header('X-State', 'base').cookie('theme', 'light')
    const replaced = base.header('X-State', 'replaced')
    const appended = replaced.header('X-State', 'extra', { append: true })
    const removed = appended.header('X-State')
    const conditional = base.header('X-Debug', undefined)
    const expiring = base.cookie('theme')

    expect(base.toResponse().headers.get('X-State')).toBe('base')
    expect(replaced.toResponse().headers.get('X-State')).toBe('replaced')
    expect(appended.toResponse().headers.get('X-State')).toBe('replaced, extra')
    expect(removed.toResponse().headers.get('X-State')).toBeNull()
    expect(conditional.toResponse().headers.get('X-Debug')).toBeNull()
    expect(base.toResponse().headers.getSetCookie()).toEqual(['theme=light; Path=/'])
    expect(expiring.toResponse().headers.getSetCookie()).toEqual([
      'theme=light; Path=/',
      'theme=; Max-Age=0; Path=/',
    ])
    expect(replaced.toResponse().headers.get('X-State')).not.toBe('extra')
  })

  it('preserves identification options and custom lifetime when expiring cookies', () => {
    const reply = new Context(new Request('http://localhost/'))
      .text('ok')
      .cookie('session', undefined, {
        path: '/app',
        domain: 'example.com',
        secure: true,
        sameSite: 'Strict',
      })
    expect(reply.toResponse().headers.getSetCookie()).toEqual([
      'session=; Max-Age=0; Domain=example.com; Path=/app; Secure; SameSite=Strict',
    ])
  })

  it('merges late context headers with reply-owned headers and cookies', () => {
    const c = new Context(new Request('http://localhost/'))
    c.res.headers.set('X-State', 'before')
    c.res.headers.append('Set-Cookie', 'context=1')
    const reply = c.text('ok').header('X-Reply', 'draft').cookie('reply', '1')
    c.res.headers.set('X-State', 'after')
    c.res.headers.set('X-Added', 'later')
    c.res.headers.set('Content-Type', 'text/custom')
    c.res.headers.append('Set-Cookie', 'context=2')
    const final = reply.header('X-Reply', 'final').cookie('reply', '1')

    expect(reply.toResponse().headers.get('X-Reply')).toBe('draft')
    expect(reply.toResponse().headers.getSetCookie()).toEqual(['context=1', 'reply=1; Path=/'])
    c.res = final
    const response = c.res
    expect(response.headers.get('X-State')).toBe('after')
    expect(response.headers.get('X-Added')).toBe('later')
    expect(response.headers.get('X-Reply')).toBe('final')
    expect(response.headers.get('Content-Type')).toBe('text/custom')
    expect(response.headers.getSetCookie()).toEqual([
      'context=1',
      'context=2',
      'reply=1; Path=/',
      'reply=1; Path=/',
    ])
  })

  it('lets explicit reply headers override the context while defaults yield to it', () => {
    const c = new Context(new Request('http://localhost/'))
    const explicit = c.json({ ok: true }).header('Content-Type', 'application/vnd.luceo+json')
    c.res.headers.set('Content-Type', 'application/problem+json')
    c.res = explicit
    expect(c.res.headers.get('Content-Type')).toBe('application/vnd.luceo+json')

    const defaulted = c.json({ ok: true })
    c.res.headers.set('Content-Type', 'application/problem+json')
    c.res = defaulted
    expect(c.res.headers.get('Content-Type')).toBe('application/problem+json')

    const deleted = c.json({ ok: true }).header('Content-Type')
    c.res.headers.set('Content-Type', 'application/problem+json')
    c.res = deleted
    expect(c.res.headers.has('Content-Type')).toBe(false)
  })

  it('defers bodyless status validation until the application materializes a chained reply', async () => {
    const errors: unknown[] = []
    const app = new Luceo()
      .get('/empty', (c) => c.noContent())
      .get('/cached', (c) => c.body(null).status(304).header('ETag', '"v1"'))
      // @ts-expect-error Check the Fetch boundary for untyped callers with a forbidden body.
      .get('/json-304', (c) => c.json({ ok: true }).status(304))
      // @ts-expect-error Check the Fetch boundary for untyped callers with a forbidden body.
      .get('/json-205', (c) => c.json(null).status(205))
      // @ts-expect-error Check the Fetch boundary for untyped callers with a forbidden body.
      .get('/text-204', (c) => c.text('x').status(204))
      .onError((error, c) => {
        errors.push(error)
        return c.text('invalid reply').status(500)
      })
    const empty = await app.request('http://localhost/empty')
    expect(empty.status).toBe(204)
    expect(empty.body).toBeNull()
    expect(empty.headers.has('Content-Type')).toBe(false)
    const cached = await app.request('http://localhost/cached')
    expect(cached.status).toBe(304)
    expect(cached.body).toBeNull()
    expect(cached.headers.get('ETag')).toBe('"v1"')

    for (const path of ['/json-304', '/json-205', '/text-204']) {
      const response = await app.request(`http://localhost${path}`)
      expect(response.status).toBe(500)
      expect(await response.text()).toBe('invalid reply')
    }
    expect(errors).toHaveLength(3)
    for (const error of errors) {
      expect(error).toBeInstanceOf(TypeError)
    }
  })

  it('limits redirect status changes to redirect codes and requires a Location', async () => {
    const errors: unknown[] = []
    const app = new Luceo()
      .get('/default', (c) => c.redirect('/login'))
      .get('/temporary', (c) => c.redirect('/next').status(307).header('X-Reason', 'temporary'))
      .get('/invalid', (c) => (c.redirect('/x').status as (code: number) => Reply)(200))
      .onError((error, c) => {
        errors.push(error)
        return c.text('invalid redirect').status(500)
      })
    const fallback = await app.request('http://localhost/default')
    expect(fallback.status).toBe(302)
    expect(fallback.headers.get('Location')).toBe('/login')
    const temporary = await app.request('http://localhost/temporary')
    expect(temporary.status).toBe(307)
    expect(temporary.headers.get('X-Reason')).toBe('temporary')
    const invalid = await app.request('http://localhost/invalid')
    expect(invalid.status).toBe(500)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toBeInstanceOf(RangeError)
    expect((errors[0] as Error).message).toBe('Invalid redirect status: 200')

    const direct = new Context(new Request('http://localhost/')).redirect('/login')
    for (const code of [301, 302, 303, 307, 308] as const) {
      expect(direct.status(code).toResponse().status).toBe(code)
    }
    const setStatus = direct.status.bind(direct) as (code: number) => Reply
    expect(() => setStatus(200)).toThrow(RangeError)
    expect(() => setStatus(304)).toThrow(RangeError)
    expect(() => new Reply(null, 302, 'redirect')).toThrow(/Location/)
    expect(() => new Reply(null, 302, 'redirect', { Location: '' })).toThrow(/Location/)
    expect(() => direct.header('Location', '').toResponse()).toThrow(/Location/)
  })

  it('exposes the native body readers and headers before materializing', async () => {
    const c = new Context(new Request('http://localhost/'))
    const reply = c.json({ value: 42 }).header('X-Reply', 'yes')
    expect(reply.toResponse().headers.get('X-Reply')).toBe('yes')
    expect(reply.toResponse().ok).toBe(true)
    expect(reply.toResponse().statusText).toBe('')
    expect(await reply.toResponse().json()).toEqual({ value: 42 })
  })

  it('chains text, html, body and redirect responses with their own metadata', async () => {
    const c = new Context(new Request('http://localhost/'))
    const text = c.text('created').status(201).header('X-Kind', 'text')
    expect(text.toResponse().status).toBe(201)
    expect(text.toResponse().headers.get('content-type')).toMatch(/^text\/plain/)
    expect(text.toResponse().headers.get('x-kind')).toBe('text')
    expect(await text.toResponse().text()).toBe('created')

    const html = c.html('<h1>Created</h1>').status(202).header('X-Kind', 'html')
    expect(html.toResponse().status).toBe(202)
    expect(html.toResponse().headers.get('content-type')).toMatch(/^text\/html/)
    expect(html.toResponse().headers.get('x-kind')).toBe('html')
    expect(await html.toResponse().text()).toBe('<h1>Created</h1>')

    const asyncHtml = await c
      .html(Promise.resolve('<p>Async</p>'))
      .then((reply) => reply.status(203).header('X-Kind', 'async-html'))
    expect(asyncHtml.toResponse().status).toBe(203)
    expect(asyncHtml.toResponse().headers.get('x-kind')).toBe('async-html')
    expect(await asyncHtml.toResponse().text()).toBe('<p>Async</p>')

    const bytes = new Uint8Array([104, 105])
    const body = c.body(bytes).status(206).header('X-Kind', 'body')
    expect(body.toResponse().status).toBe(206)
    expect(body.toResponse().headers.get('x-kind')).toBe('body')
    expect(new TextDecoder().decode(await body.toResponse().arrayBuffer())).toBe('hi')

    const redirect = c.redirect('/next').status(307).header('X-Kind', 'redirect')
    const redirectResponse = redirect.toResponse()
    expect(redirectResponse.status).toBe(307)
    expect(redirectResponse.headers.get('Location')).toBe('/next')
    expect(redirectResponse.headers.get('x-kind')).toBe('redirect')
  })

  it('keeps xml and download helpers chainable', async () => {
    const c = new Context(new Request('http://localhost/'))
    const xml = c.xml('<ok>yes</ok>').status(201).header('X-Kind', 'xml')
    expect(xml).toBeInstanceOf(Reply)
    expect(xml.toResponse().headers.get('Content-Type')).toBe('application/xml; charset=UTF-8')
    expect(xml.toResponse().headers.get('X-Kind')).toBe('xml')
    expect(xml.toResponse().status).toBe(201)
    expect(await xml.toResponse().text()).toBe('<ok>yes</ok>')

    const download = c.download('hello', "report (final)'.txt").status(206).header('X-Kind', 'file')
    expect(download).toBeInstanceOf(Reply)
    expect(download.toResponse().headers.get('Content-Disposition')).toBe(
      "attachment; filename*=UTF-8''report%20%28final%29%27.txt"
    )
    expect(download.toResponse().headers.get('X-Kind')).toBe('file')
    expect(download.toResponse().status).toBe(206)
    expect(await download.toResponse().text()).toBe('hello')
  })

  it('keeps the route parameters, validator and middleware behavior through the reply chain', async () => {
    let token = ''
    const app = new Luceo()
      .get('/users/:id', (c) => {
        token = c.req.param('id')
        return c
          .json({ id: token } as const)
          .header('X-Base', 'yes')
          .status(201)
          .header('X-Trace', `user-${token}`)
      })
      .post(
        '/items',
        validator('json', (value, c) => {
          if (!value || typeof value.name !== 'string') {
            return c.json({ error: 'name required' }).status(422).header('X-Validated', 'failed')
          }
          return value
        }),
        (c) => c.json(c.req.validated.json).status(201).header('X-Validated', 'passed')
      )

    const user = await app.request('http://localhost/users/42')
    expect(token).toBe('42')
    expect(user.status).toBe(201)
    expect(user.headers.get('x-base')).toBe('yes')
    expect(user.headers.get('x-trace')).toBe('user-42')
    expect(await user.json()).toEqual({ id: '42' })

    const invalid = await app.request('http://localhost/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    expect(invalid.status).toBe(422)
    expect(invalid.headers.get('x-validated')).toBe('failed')
    expect(await invalid.json()).toEqual({ error: 'name required' })

    const valid = await app.request('http://localhost/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'book' }),
    })
    expect(valid.status).toBe(201)
    expect(valid.headers.get('x-validated')).toBe('passed')
    expect(await valid.json()).toEqual({ name: 'book' })
  })

  it('normalizes replies at middleware, error, not-found and response-assignment boundaries', async () => {
    let reached = false
    const app = new Luceo()
      .use('/blocked/*', async (c) =>
        c.json({ error: 'blocked' }).status(403).header('X-Guard', 'yes')
      )
      .use('/traced/*', async (c, next) => {
        await next()
        c.res.headers.set('X-Outer', 'seen')
      })
      .get('/blocked/private', (c) => {
        reached = true
        return c.text('unreachable')
      })
      .get('/traced/ok', (c) => c.text('ok').status(202).header('X-Inner', 'yes'))
      .get('/boom', () => {
        throw new Error('boom')
      })
      .onError((error, c) =>
        c
          .json({ message: (error as Error).message })
          .status(418)
          .header('X-Error', 'yes')
      )
      .notFound((c) => c.text('not here').status(404).header('X-NotFound', 'yes'))

    const blocked = await app.request('http://localhost/blocked/private')
    expect(reached).toBe(false)
    expect(blocked.status).toBe(403)
    expect(blocked.headers.get('x-guard')).toBe('yes')
    expect(await blocked.json()).toEqual({ error: 'blocked' })

    const traced = await app.request('http://localhost/traced/ok')
    expect(traced.status).toBe(202)
    expect(traced.headers.get('x-inner')).toBe('yes')
    expect(traced.headers.get('x-outer')).toBe('seen')
    expect(await traced.text()).toBe('ok')

    const failed = await app.request('http://localhost/boom')
    expect(failed.status).toBe(418)
    expect(failed.headers.get('x-error')).toBe('yes')
    expect(await failed.json()).toEqual({ message: 'boom' })

    const missing = await app.request('http://localhost/absent')
    expect(missing.status).toBe(404)
    expect(missing.headers.get('x-notfound')).toBe('yes')
    expect(await missing.text()).toBe('not here')
  })

  it('normalizes replies on HTTPException and on direct context response assignment', async () => {
    const c = new Context(new Request('http://localhost/'))
    c.res.headers.set('X-Prepared', 'yes')
    c.res = c.json({ assigned: true }).status(202).header('X-After', 'yes')
    expect(c.res.status).toBe(202)
    expect(c.res.headers.get('x-prepared')).toBe('yes')
    expect(c.res.headers.get('x-after')).toBe('yes')
    expect(await c.res.json()).toEqual({ assigned: true })

    const exception = new HTTPException(409, {
      res: c.text('conflict').status(409).header('X-Conflict', 'yes'),
    })
    const response = exception.getResponse()
    expect(response).toBeInstanceOf(Response)
    expect(response.status).toBe(409)
    expect(response.headers.get('x-conflict')).toBe('yes')
    expect(await response.text()).toBe('conflict')
  })

  it('infers body, format and status through each chain step', () => {
    const c = new Context(new Request('http://localhost/'))
    const original = c.json({ id: 1 } as const)
    const created = original.status(201).header('X-Created', 'yes')
    const changed = created.status(202)
    const text = c.text('hello').status(203).header('X-Text', 'yes')
    const html = c.html('<h1>hello</h1>').status(203).header('X-Html', 'yes')
    const body = c.body(null).status(205).header('X-Body', 'yes')
    const redirect = c.redirect('/next').status(307).header('X-Redirect', 'yes')
    const asyncHtml = c.html(Promise.resolve('<p>hello</p>'))
    const decorated = created
      .header('X-Decorated', 'yes')
      .cookie('session', 'abc', { httpOnly: true })
    const expired = decorated.header('X-Removed', undefined).cookie('session')

    expectTypeOf(original).toEqualTypeOf<Reply<{ readonly id: 1 }, 200, 'json'>>()
    expectTypeOf(created).toEqualTypeOf<Reply<{ readonly id: 1 }, 201, 'json'>>()
    expectTypeOf(changed).toEqualTypeOf<Reply<{ readonly id: 1 }, 202, 'json'>>()
    expectTypeOf(decorated).toEqualTypeOf<Reply<{ readonly id: 1 }, 201, 'json'>>()
    expectTypeOf(expired).toEqualTypeOf<Reply<{ readonly id: 1 }, 201, 'json'>>()
    type CreatedBody = typeof created._data
    expectTypeOf<CreatedBody>().toEqualTypeOf<{ readonly id: 1 }>()
    expectTypeOf<ReplyMeta<typeof created>>().toEqualTypeOf<[201, 'json']>()
    expectTypeOf<ReplyMeta<typeof changed>>().toEqualTypeOf<[202, 'json']>()
    expectTypeOf<ReplyMeta<typeof text>>().toEqualTypeOf<[203, 'text']>()
    expectTypeOf<ReplyMeta<typeof html>>().toEqualTypeOf<[203, 'html']>()
    expectTypeOf<ReplyMeta<typeof body>>().toEqualTypeOf<[205, 'body']>()
    expectTypeOf<ReplyMeta<typeof redirect>>().toEqualTypeOf<[307, 'redirect']>()
    expectTypeOf<Awaited<typeof asyncHtml>>().toEqualTypeOf<Reply<string, 200, 'html'>>()

    if (Math.random() > 1) {
      // @ts-expect-error append was folded into header()
      decorated.append('X-Test', 'no')
      // @ts-expect-error cookie deletion uses cookie(name)
      decorated.deleteCookie('session')
      // @ts-expect-error header values are strings or undefined
      decorated.header('X-Test', 1)
      // @ts-expect-error cookie values are strings or undefined
      decorated.cookie('session', 1)
    }
  })

  it('preserves chained status and body types in the typed HTTP client', async () => {
    const app = new Luceo()
      .get('/created', (c) =>
        c
          .json({ ok: true } as const)
          .status(201)
          .header('X-Created', 'yes')
      )
      .get('/text', (c) => c.text('hello').status(202).header('X-Text', 'yes'))
      .get('/redirect', (c) => c.redirect('/created').status(307).header('X-Redirect', 'yes'))
      .get('/union/:kind', (c) =>
        c.req.param('kind') === 'one'
          ? c.json({ kind: 'one' } as const).status(200)
          : c.json({ kind: 'two' } as const).status(201)
      )

    const client = hc<typeof app>('', { fetch: app.request })
    const created = await client.created.$get()
    const text = await client.text.$get()
    const redirect = await client.redirect.$get(undefined, { init: { redirect: 'manual' } })
    const one = await client.union[':kind'].$get({ param: { kind: 'one' } })

    expect(created.status).toBe(201)
    expect(created.headers.get('x-created')).toBe('yes')
    expect(await created.json()).toEqual({ ok: true })
    expectTypeOf(created.status).toEqualTypeOf<201>()
    type CreatedJSON = Awaited<ReturnType<typeof created.json>>
    expectTypeOf<CreatedJSON>().toEqualTypeOf<{ readonly ok: true }>()

    expect(text.status).toBe(202)
    expect(text.headers.get('x-text')).toBe('yes')
    expect(await text.text()).toBe('hello')
    expectTypeOf(text.status).toEqualTypeOf<202>()
    type TextValue = Awaited<ReturnType<typeof text.text>>
    expectTypeOf<TextValue>().toEqualTypeOf<'hello'>()

    expect(redirect.status).toBe(307)
    expect(redirect.headers.get('location')).toContain('/created')
    expectTypeOf(redirect.status).toEqualTypeOf<307>()

    type UnionResponse = InferResponseType<(typeof client.union)[':kind']['$get']>
    expectTypeOf<UnionResponse>().toEqualTypeOf<
      { readonly kind: 'one' } | { readonly kind: 'two' }
    >()
    expect(one.status).toBe(200)
    expect(await one.json()).toEqual({ kind: 'one' })
    expectTypeOf(one.status).toEqualTypeOf<200 | 201>()
    expectTypeOf<InferResponseType<(typeof client.union)[':kind']['$get'], 200>>().toEqualTypeOf<{
      readonly kind: 'one'
    }>()
    expectTypeOf<InferResponseType<(typeof client.union)[':kind']['$get'], 201>>().toEqualTypeOf<{
      readonly kind: 'two'
    }>()
  })
})

describe('Response lifecycle', () => {
  it('uses the not-found boundary for an absent sync or async response in both dispatchers', async () => {
    const single = new Luceo()
      .notFound((c) => c.json({ missing: true }).status(404).header('X-Missing', 'single'))
      // @ts-expect-error deliberately missing a response
      .get('/sync', (c) => {
        c.res.headers.set('X-Prepared', 'yes')
      })
      .get('/async', async (c) => {
        c.res.headers.set('X-Prepared', 'yes')
      })

    for (const path of ['/sync', '/async']) {
      const res = await single.request(path)
      expect(res.status).toBe(404)
      expect(res.headers.get('x-missing')).toBe('single')
      expect(res.headers.get('x-prepared')).toBe('yes')
      expect(await res.json()).toEqual({ missing: true })
    }

    const composed = new Luceo()
      .use('/multi/*', async (c, next) => {
        await next()
        c.res.headers.set('X-After', 'seen')
      })
      .notFound((c) => c.text('missing in middleware').status(404))
      // @ts-expect-error deliberately missing a response
      .get('/multi/sync', () => {})
      .get('/multi/async', async () => {})

    for (const path of ['/multi/sync', '/multi/async']) {
      const res = await composed.request(path)
      expect(res.status).toBe(404)
      expect(res.headers.get('x-after')).toBe('seen')
      expect(await res.text()).toBe('missing in middleware')
    }
  })

  it('materializes chained error replies and lets middleware inspect a handled error', async () => {
    const failure = new Error('failed')
    let calls = 0
    const app = new Luceo()
      .use('/observed/*', async (c, next) => {
        await next()
        if (c.error === failure) {
          c.res.headers.set('X-Observed', 'yes')
        }
      })
      .get('/observed/sync', () => {
        throw failure
      })
      .get('/observed/async', async () => {
        throw failure
      })
      .onError((error, c) => {
        calls++
        return c.json({ message: error.message }).status(500).header('X-Error', 'handled')
      })

    for (const path of ['/observed/sync', '/observed/async']) {
      const res = await app.request(path)
      expect(res.status).toBe(500)
      expect(res.headers.get('x-error')).toBe('handled')
      expect(res.headers.get('x-observed')).toBe('yes')
      expect(await res.json()).toEqual({ message: 'failed' })
    }
    expect(calls).toBe(2)
  })

  it('propagates an error from onError without invoking it again', async () => {
    const secondary = new Error('secondary failure')
    let calls = 0

    for (const mode of ['throw', 'reject', 'reply'] as const) {
      const app = new Luceo()
        .get('/single', () => {
          throw new Error('primary')
        })
        .use('/multi/*', async (_c, next) => next())
        .get('/multi/route', () => {
          throw new Error('primary')
        })
        .onError((_error, c) => {
          calls++
          if (mode === 'throw') throw secondary
          if (mode === 'reject') return Promise.reject(secondary)
          return c.json({ bad: 1n as unknown as number })
        })

      for (const path of ['/single', '/multi/route']) {
        calls = 0
        const request = Promise.resolve().then(() => app.request(path))
        if (mode === 'reply') {
          await expect(request).rejects.toBeInstanceOf(TypeError)
        } else {
          await expect(request).rejects.toBe(secondary)
        }
        expect(calls).toBe(1)
      }
    }
  })
})

describe('Response headers', () => {
  it('gives explicit reply headers priority while retaining context cookies', async () => {
    const app = new Luceo().get('/', (c) => {
      c.res.headers.set('X-Priority', 'context')
      c.res.headers.set('Set-Cookie', 'first=1; Path=/')
      return c
        .json({ ok: true } as const)
        .status(201)
        .header('X-Priority', 'reply')
        .header('Content-Type', 'application/vnd.example+json')
        .cookie('second', '2', { path: '/' })
    })

    const res = await app.request('/')
    expect(res.status).toBe(201)
    expect(res.headers.get('x-priority')).toBe('reply')
    expect(res.headers.get('content-type')).toBe('application/vnd.example+json')
    expect(res.headers.getSetCookie()).toEqual(['first=1; Path=/', 'second=2; Path=/'])
    expect(await res.json()).toEqual({ ok: true })
  })

  it('allows middleware to add headers and cookies after next()', async () => {
    const app = new Luceo()
      .use('/after/*', async (c, next) => {
        await next()
        c.res.headers.set('X-After', 'middleware')
        c.res.headers.append('Set-Cookie', 'after=1; Path=/')
      })
      .get('/after/json', (c) =>
        c.json({ ok: true }).header('Set-Cookie', 'handler=1; Path=/', { append: true }).status(202)
      )

    const res = await app.request('/after/json')
    expect(res.status).toBe(202)
    expect(res.headers.get('x-after')).toBe('middleware')
    expect(res.headers.getSetCookie()).toEqual(['handler=1; Path=/', 'after=1; Path=/'])
    expect(await res.json()).toEqual({ ok: true })
  })

  it('updates an immutable finalized response and drops stale format headers on new replies', async () => {
    const c = new Context(new Request('http://localhost/'))
    c.res = Response.redirect('http://localhost/next', 302)
    c.res.headers.set('X-After', 'yes')
    expect(c.res.status).toBe(302)
    expect(c.res.headers.get('x-after')).toBe('yes')

    c.res = Response.json({ old: true })
    const text = c.text('hello').toResponse()
    expect(text.headers.get('content-type')).toMatch(/^text\/plain/)
    expect(await text.text()).toBe('hello')
  })
})
