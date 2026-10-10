import { describe, expect, it, vi } from 'vitest'

import { createLiveSource } from './live-source.ts'

/**
 * **`GET /live` as the guard reads it** (5L-A): every way of not getting the figures is its own named state, and an
 * answer of the wrong shape is never taken for one of the right shape.
 */
const SNAPSHOT = {
  account: { number: 53_196_379, currency: 'USD', balance_minor: 995_865, equity_minor: 994_950 },
  positions: [{
    ticket: 'POSITION:386000001', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 5, price_scale: 100,
    entry_scaled: 415_000, stop_scaled: null, target_scaled: null, profit_minor: -915, swap_minor: 0, opened_broker_time_unix: 1_791_295_080,
  }],
}

const answering = (status: number, body: unknown) => vi.fn(() => Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })))
const sourceOf = (fetchImpl: ReturnType<typeof answering>) => createLiveSource('http://127.0.0.1:1/', fetchImpl)

describe('createLiveSource', () => {
  it('asks with GET, at /live, and contacts nothing until it is read', async () => {
    const fetchImpl = answering(200, SNAPSHOT)
    const source = sourceOf(fetchImpl)
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(await source.readLive()).toEqual({ state: 'present', snapshot: SNAPSHOT })
    expect(fetchImpl).toHaveBeenCalledWith('http://127.0.0.1:1/live', expect.objectContaining({ method: 'GET', redirect: 'error' }))
  })

  it('names each absence: no terminal, a connector from before the route, no connector', async () => {
    expect(await sourceOf(answering(503, { reason: 'terminal' })).readLive()).toEqual({ state: 'absent', reason: 'terminal' })
    expect(await sourceOf(answering(404, { ok: false })).readLive()).toEqual({ state: 'absent', reason: 'route' })
    const refused = vi.fn(() => Promise.reject(new TypeError('fetch failed')))
    expect(await createLiveSource('http://127.0.0.1:1', refused as unknown as typeof fetch).readLive()).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('is absent, not stuck, when the connector does not answer within its bound', async () => {
    const never = vi.fn((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => { reject(new DOMException('timed out', 'TimeoutError')) })
    }))
    expect(await createLiveSource('http://127.0.0.1:1', never as unknown as typeof fetch, 20).readLive()).toEqual({ state: 'absent', reason: 'connector' })
  })

  it.each([
    ['a refused conversion', 502, { ok: false, reason: 'conversion' }],
    ['a body that is not JSON', 200, 'not json'],
    ['a float where an integer of minor units belongs', 200, { ...SNAPSHOT, account: { ...SNAPSHOT.account, equity_minor: 9949.5 } }],
    ['a field nobody asked for', 200, { ...SNAPSHOT, account: { ...SNAPSHOT.account, margin_minor: 1 } }],
    ['a position with no opening time', 200, { ...SNAPSHOT, positions: [{ ...SNAPSHOT.positions[0], opened_broker_time_unix: 0 }] }],
    ['a position under an order’s ticket', 200, { ...SNAPSHOT, positions: [{ ...SNAPSHOT.positions[0], ticket: 'ORDER:1' }] }],
  ])('calls %s unreadable — a defect, never an absence and never figures', async (_name, status, body) => {
    expect((await sourceOf(answering(status, body)).readLive()).state).toBe('unreadable')
  })
})
