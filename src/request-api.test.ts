import { expectTypeOf } from 'vitest'
import { z } from 'zod'

import { Luceo } from './luceo'
import { LuceoRequest } from './request'
import { validator } from './validator'

describe('Request validation', () => {
  const schema = z.object({ id: z.string().transform(Number) })
  const url = 'https://example.test/items?id=12'

  it('infers transformed query values and supports an explicit source', async () => {
    const req = new LuceoRequest(new Request(url, { headers: { Cookie: 'id=34; name=Lu%20Ceo' } }))
    const query = await req.validate(schema)
    expectTypeOf(query).toEqualTypeOf<{ id: number }>()
    expect(query.id).toBe(12)
    expect((await req.validate(schema, 'cookie')).id).toBe(34)
    expect(req.cookie('name')).toBe('Lu Ceo')
    expect(req.cookie('absent')).toBeUndefined()
    expect(req.cookie('constructor')).toBeUndefined()
    expect(req.cookie('__proto__')).toBeUndefined()
  })

  it('supports asynchronous schemas and reuses cached JSON', async () => {
    const req = new LuceoRequest(
      new Request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/problem+json' },
        body: '{"id":"7"}',
      })
    )
    expect(await req.validate(schema.transform(async (v) => v.id + 1))).toBe(8)
    expect(await req.json()).toEqual({ id: '7' })
  })

  it('keeps repeated fields in forms and reuses parsed form data', async () => {
    const req = new LuceoRequest(
      new Request(url, { method: 'POST', body: new URLSearchParams('id=5&tag=a&tag=b') })
    )
    const parsed = await req.validate(schema.extend({ tag: z.array(z.string()) }))
    expect(parsed).toEqual({ id: 5, tag: ['a', 'b'] })
    expect(await req.form({ all: true })).toEqual({ id: '5', tag: ['a', 'b'] })
  })

  it('responds with 400 and a field path for invalid input', async () => {
    const app = new Luceo().post('/', async (c) => c.json(await c.req.validate(schema)))
    const send = (body: string) =>
      app.request('/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
    const response = await send('{"id":false}')
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      error: 'Validation failed',
      issues: [{ slot: 'json', issues: [{ path: 'id' }] }],
    })
    expect((await send('{')).status).toBe(400)
  })

  it('keeps middleware output separate from direct validation', async () => {
    const app = new Luceo<{ Variables: { id: number } }>().get(
      '/',
      validator('query', () => ({ id: 1 })),
      async (c) => {
        c.var.id = c.req.validated.query.id
        const direct = await c.req.validate(schema)
        return c.json([c.var.id, direct.id, c.req.validated.query.id])
      }
    )
    expect(await (await app.request('/?id=2')).json()).toEqual([1, 2, 1])
  })

  it('reads registered validation output through valid()', async () => {
    const app = new Luceo().post(
      '/items',
      validator('json', (input: { id: string }) => ({ id: Number(input.id), source: 'json' })),
      (c) => {
        expectTypeOf(c.req.valid('json')).toEqualTypeOf<{ id: number; source: string }>()
        expectTypeOf(c.req.validated.json).toEqualTypeOf<{ id: number; source: string }>()
        const direct = c.req.valid('json')
        expect(direct).toBe(c.req.validated.json)
        return c.json(direct)
      }
    )
    const response = await app.request('/items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"id":"12"}',
    })
    expect(await response.json()).toEqual({ id: 12, source: 'json' })
  })

  it('validates a parsed body once per schema and request', async () => {
    let calls = 0
    const counted = z.object({ id: z.string() }).transform((value) => {
      calls++
      return { id: Number(value.id) }
    })
    const req = new LuceoRequest(
      new Request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"id":"8"}',
      })
    )
    expect(await req.validate(counted)).toEqual({ id: 8 })
    expect(await req.validate(counted)).toEqual({ id: 8 })
    expect(calls).toBe(1)

    const rejected = z.object({ id: z.string() })
    const bad = new LuceoRequest(
      new Request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"id":false}',
      })
    )
    await expect(bad.validate(rejected)).rejects.toThrow('Validation failed')
    await expect(bad.validate(rejected)).rejects.toThrow('Validation failed')
  })

  it('checks the wire format before schemas and passes the parsed value as-is', async () => {
    const unsupported = new LuceoRequest(
      new Request(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: 'text' })
    )
    await expect(unsupported.validate(z.object({ name: z.string().optional() }))).rejects.toThrow(
      'Unsupported Media Type'
    )

    const mismatch = new LuceoRequest(
      new Request(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
    )
    await expect(mismatch.validate(z.unknown(), 'form')).rejects.toThrow('Unsupported Media Type')

    for (const body of ['null', '[]', '0', 'false']) {
      const req = new LuceoRequest(
        new Request(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
        })
      )
      expect(await req.validate(z.unknown())).toEqual(JSON.parse(body))
    }
  })
})
