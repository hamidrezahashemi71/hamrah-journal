import { describe, expect, it, vi } from 'vitest'

import { createOhlcBarsSource, NO_OHLC_BARS } from './bars-source.ts'

/**
 * **`GET /bars?…&ohlc=1` as the SP2L pass reads it** (SIG-A, D-852): the plain read's states, plus the one this flag adds
 * — a connector from before it answers the three-field bar, and that is `old_connector` (restart it once), never "no
 * bars" and never a bar with an open guessed from somewhere.
 */
const OHLC = {
  symbol: 'XAUUSD', timeframe: 'M1', price_scale: 1000,
  bars: [{ time: 1_791_286_560, open_scaled: 4_160_500, high_scaled: 4_161_200, low_scaled: 4_159_850, close_scaled: 4_160_900 }],
}
const PLAIN = { ...OHLC, bars: [{ time: 1_791_286_560, high_scaled: 4_161_200, low_scaled: 4_159_850 }] }

const answering = (status: number, body: unknown) => vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })))
const read = (fetchImpl: ReturnType<typeof answering>) => createOhlcBarsSource('http://127.0.0.1:1/', fetchImpl).readOhlcBars('XAUUSD', 1_791_286_560, 1_791_286_620)

describe('createOhlcBarsSource', () => {
  it('asks the same route with ohlc=1, and takes the bars with their open and close', async () => {
    const fetchImpl = answering(200, OHLC)
    expect(await read(fetchImpl)).toEqual({ state: 'present', snapshot: OHLC })
    expect(fetchImpl).toHaveBeenCalledWith('http://127.0.0.1:1/bars?symbol=XAUUSD&from=1791286560&to=1791286620&ohlc=1', expect.objectContaining({ method: 'GET', redirect: 'error' }))
  })

  it('says old_connector when the answer is the three-field bar of a connector that ignored the flag', async () => {
    expect(await read(answering(200, PLAIN))).toEqual({ state: 'absent', reason: 'old_connector' })
  })

  it('names the plain read\'s absences the same way', async () => {
    expect(await read(answering(503, { reason: 'terminal' }))).toEqual({ state: 'absent', reason: 'terminal' })
    expect(await read(answering(404, { ok: false }))).toEqual({ state: 'absent', reason: 'route' })
    expect(await NO_OHLC_BARS.readOhlcBars('XAUUSD', 1, 2)).toEqual({ state: 'absent', reason: 'connector' })
  })

  it.each([
    ['an open above the high', { ...OHLC, bars: [{ ...OHLC.bars[0], open_scaled: 4_161_201 }] }],
    ['a close below the low', { ...OHLC, bars: [{ ...OHLC.bars[0], close_scaled: 4_159_849 }] }],
    ['a field nobody asked for', { ...OHLC, bars: [{ ...OHLC.bars[0], spread: 25 }] }],
    ['an answer about another symbol', { ...OHLC, symbol: 'EURUSD' }],
    ['a bar that does not open on a whole minute', { ...OHLC, bars: [{ ...OHLC.bars[0], time: 1_791_286_590 }] }],
    ['two bars of one minute', { ...OHLC, bars: [OHLC.bars[0], OHLC.bars[0]] }],
    ['bars out of order', { ...OHLC, bars: [{ ...OHLC.bars[0], time: 1_791_286_620 }, OHLC.bars[0]] }],
  ])('calls %s unreadable — never bars', async (_name, body) => {
    expect((await read(answering(200, body))).state).toBe('unreadable')
  })
})
