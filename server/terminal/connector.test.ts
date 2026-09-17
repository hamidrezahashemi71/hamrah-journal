import { describe, expect, it, vi } from 'vitest'

import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { createTerminalSource } from './connector.ts'

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function sourceAnswering(answer: () => Promise<Response>) {
  const fetchImpl = vi.fn<typeof fetch>(answer)
  return { fetchImpl, source: createTerminalSource('http://127.0.0.1:18813/', fetchImpl, 50) }
}

describe('createTerminalSource', () => {
  it('contacts nothing until it is read', () => {
    const { fetchImpl } = sourceAnswering(() => Promise.resolve(json(200, SNAPSHOT)))
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('reads the snapshot with GET, and only GET', async () => {
    const { fetchImpl, source } = sourceAnswering(() => Promise.resolve(json(200, SNAPSHOT)))
    expect(await source.read()).toEqual({ state: 'present', snapshot: SNAPSHOT })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const [url, init] = fetchImpl.mock.calls[0] ?? []
    expect(url).toBe('http://127.0.0.1:18813/snapshot')
    expect(init?.method).toBe('GET')
    expect(init?.body).toBeUndefined()
  })

  it('reports its resolved address', () => {
    expect(sourceAnswering(() => Promise.resolve(json(200, SNAPSHOT))).source.url).toBe('http://127.0.0.1:18813')
  })

  it('reads a refused connection as absence of the connector', async () => {
    const { source } = sourceAnswering(() => Promise.reject(new TypeError('fetch failed')))
    expect(await source.read()).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('reads a connector that never answers as absence, within its bound', async () => {
    const hung = createTerminalSource('http://127.0.0.1:18813', (_url, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => { reject(new DOMException('timed out', 'TimeoutError')) })
      }), 50)
    expect(await hung.read()).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('reads a 503 as absence of the terminal', async () => {
    const { source } = sourceAnswering(() => Promise.resolve(json(503, { ok: false, reason: 'terminal', error: 'not running' })))
    expect(await source.read()).toEqual({ state: 'absent', reason: 'terminal' })
  })

  it('reads any other failure as unreadable, with the reason given', async () => {
    const { source } = sourceAnswering(() => Promise.resolve(json(502, { ok: false, error: 'price 4394.125 does not fit' })))
    expect(await source.read()).toEqual({ state: 'unreadable', detail: 'the connector answered 502: price 4394.125 does not fit' })
  })

  it('reads a body that is not JSON as unreadable', async () => {
    const { source } = sourceAnswering(() => Promise.resolve(new Response('<html>', { status: 200 })))
    expect(await source.read()).toMatchObject({ state: 'unreadable' })
  })

  it.each([
    ['a float price', { ...SNAPSHOT, orders: [{ ...SNAPSHOT.orders[0], entry_scaled: 4394.12 }] }, 'orders.0.entry_scaled'],
    ['a bare ticket', { ...SNAPSHOT, orders: [{ ...SNAPSHOT.orders[0], ticket: '375371967' }] }, 'orders.0.ticket'],
    ['a position ticket on an order', { ...SNAPSHOT, orders: [{ ...SNAPSHOT.orders[0], ticket: 'POSITION:1' }] }, 'orders.0.ticket'],
    ['an order ticket on a position', { ...SNAPSHOT, positions: [{ ...SNAPSHOT.positions[0], ticket: 'ORDER:1' }] }, 'positions.0.ticket'],
    ['a scale that is not a power of ten', { ...SNAPSHOT, positions: [{ ...SNAPSHOT.positions[0], price_scale: 256 }] }, 'positions.0.price_scale'],
    ['a money field nobody asked for', { ...SNAPSHOT, positions: [{ ...SNAPSHOT.positions[0], profit: -3.5 }] }, 'positions.0'],
  ])('refuses %s as unreadable, never as absent', async (_label, body, where) => {
    const { source } = sourceAnswering(() => Promise.resolve(json(200, body)))
    const reading = await source.read()
    expect(reading.state).toBe('unreadable')
    expect(reading.state === 'unreadable' ? reading.detail : '').toContain(where)
  })

  it('passes a caller abort through rather than calling it absence', async () => {
    const controller = new AbortController()
    const { source } = sourceAnswering(() => {
      controller.abort()
      return Promise.reject(new DOMException('aborted', 'AbortError'))
    })
    await expect(source.read(controller.signal)).rejects.toThrow('aborted')
  })
})
