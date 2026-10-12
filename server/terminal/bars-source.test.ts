import { describe, expect, it, vi } from 'vitest'

import { createBarsSource, NO_BARS } from './bars-source.ts'

/**
 * **`GET /bars` as the excursion reads it** (EXIT-PRICE part 2): every way of not getting bars is its own named state,
 * and an answer of the wrong shape — or about another symbol — is never taken for bars.
 */
const BARS = {
  symbol: 'XAUUSD', timeframe: 'M1', price_scale: 100,
  bars: [{ time: 1_791_286_560, high_scaled: 416_120, low_scaled: 415_985 }, { time: 1_791_286_620, high_scaled: 416_305, low_scaled: 416_010 }],
}

const answering = (status: number, body: unknown) => vi.fn(() => Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })))
const sourceOf = (fetchImpl: ReturnType<typeof answering>) => createBarsSource('http://127.0.0.1:1/', fetchImpl)
const read = (fetchImpl: ReturnType<typeof answering>) => sourceOf(fetchImpl).readBars('XAUUSD', 1_791_286_560, 1_791_286_620)

describe('createBarsSource', () => {
  it('asks with GET, at /bars, with the symbol and whole-second bounds, and contacts nothing until it is read', async () => {
    const fetchImpl = answering(200, BARS)
    const source = sourceOf(fetchImpl)
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(await source.readBars('XAUUSD', 1_791_286_560, 1_791_286_620)).toEqual({ state: 'present', snapshot: BARS })
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://127.0.0.1:1/bars?symbol=XAUUSD&from=1791286560&to=1791286620',
      expect.objectContaining({ method: 'GET', redirect: 'error' }),
    )
  })

  it('names each absence: no terminal, a connector from before the route, no connector', async () => {
    expect(await read(answering(503, { reason: 'terminal' }))).toEqual({ state: 'absent', reason: 'terminal' })
    // The compatibility case: a new server beside a connector not yet restarted. Blank figures, never a defect.
    expect(await read(answering(404, { ok: false, error: 'unknown path /bars' }))).toEqual({ state: 'absent', reason: 'route' })
    const refused = vi.fn(() => Promise.reject(new TypeError('fetch failed')))
    expect(await createBarsSource('http://127.0.0.1:1', refused as unknown as typeof fetch).readBars('XAUUSD', 1, 2)).toEqual({ state: 'absent', reason: 'connector' })
    expect(await NO_BARS.readBars('XAUUSD', 1, 2)).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('is absent, not stuck, when the connector does not answer within its bound', async () => {
    const never = vi.fn((_url: string | URL | Request, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => { reject(new DOMException('timed out', 'TimeoutError')) })
    }))
    expect(await createBarsSource('http://127.0.0.1:1', never as unknown as typeof fetch, 20).readBars('XAUUSD', 1, 2)).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('takes an empty window as bars: none is an answer, and what it means is the reading’s to say', async () => {
    expect(await read(answering(200, { ...BARS, bars: [] }))).toEqual({ state: 'present', snapshot: { ...BARS, bars: [] } })
  })

  it.each([
    ['a refused conversion', 502, { ok: false, reason: 'conversion' }],
    ['a body that is not JSON', 200, 'not json'],
    ['a float where a scaled price belongs', 200, { ...BARS, bars: [{ time: 1_791_286_560, high_scaled: 4161.2, low_scaled: 415_985 }] }],
    ['a field nobody asked for', 200, { ...BARS, bars: [{ ...BARS.bars[0], spread: 25 }] }],
    ['a timeframe the journal does not store', 200, { ...BARS, timeframe: 'M5' }],
    ['a scale that is not a power of ten', 200, { ...BARS, price_scale: 256 }],
    ['an answer about another symbol', 200, { ...BARS, symbol: 'EURUSD' }],
  ])('calls %s unreadable — a defect, never an absence and never bars', async (_name, status, body) => {
    expect((await read(answering(status, body))).state).toBe('unreadable')
  })
})
