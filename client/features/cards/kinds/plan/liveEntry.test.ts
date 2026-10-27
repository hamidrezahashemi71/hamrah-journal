import { describe, expect, it } from 'vitest'

import type { QuoteAnswer } from '../../../../../shared/quote.ts'
import { liveEntryAge, liveEntryBlock, pressLiveEntry, type LiveEntryRead } from './liveEntry.ts'

/**
 * «قیمت لحظه‌ای» (PLAN-2 item 1, D-766): one read per press and none without one; Ask for a buy, Bid for a sell; greyed
 * with the reason. Gold at FeneFX's three decimals: Bid 4150.120, Ask 4150.450.
 */
const READ_AT = '2026-10-27T12:00:00.000Z'
const QUOTE: QuoteAnswer = { state: 'present', symbol: 'XAUUSD', price_scale: 1000, bid_scaled: 4_150_120, ask_scaled: 4_150_450, age_seconds: 2, read_at: READ_AT }

async function press(direction: 'LONG' | 'SHORT', answer: QuoteAnswer | Error) {
  const placed: string[] = []
  let reads = 0
  const read = await pressLiveEntry({
    symbol: 'XAUUSD', direction,
    read: () => { reads += 1; return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer) },
    place: (text) => placed.push(text),
  })
  return { read, placed, reads }
}

describe('a press fills the entry from the side that fills it', () => {
  it('Ask for a buy, Bid for a sell — one read each', async () => {
    const buy = await press('LONG', QUOTE)
    expect(buy.placed).toEqual(['4150.450'])
    expect(buy.reads).toBe(1)
    const sell = await press('SHORT', QUOTE)
    expect(sell.placed).toEqual(['4150.120'])
    expect(sell.reads).toBe(1)
  })

  it('no price, no fill: the reason greys the button for that symbol and side, and a failed read is «connector»', async () => {
    const closed = await press('LONG', { state: 'absent', reason: 'stale' })
    expect(closed.placed).toEqual([])
    expect(liveEntryBlock('XAUUSD', 'LONG', closed.read)).toBe('stale')
    // Another side or symbol asks again.
    expect(liveEntryBlock('XAUUSD', 'SHORT', closed.read)).toBeNull()
    expect(liveEntryBlock('EURUSD', 'LONG', closed.read)).toBeNull()
    const gone = await press('LONG', new Error('fetch failed'))
    expect(gone.placed).toEqual([])
    expect(liveEntryBlock('XAUUSD', 'LONG', gone.read)).toBe('connector')
  })

  it('greyed before there is a symbol and a side — with no read', () => {
    expect(liveEntryBlock(null, 'LONG', null)).toBe('no-symbol')
    expect(liveEntryBlock('XAUUSD', null, null)).toBe('no-side')
    expect(liveEntryBlock('XAUUSD', 'LONG', null)).toBeNull()
  })
})

describe('the price’s age beside the box', () => {
  const taken: LiveEntryRead = { symbol: 'XAUUSD', direction: 'LONG', answer: QUOTE }
  const at = (seconds: number): number => Date.parse(READ_AT) + seconds * 1000

  it('counts on from the read while the box still holds the price — past ten seconds too', () => {
    expect(liveEntryAge(taken, 'XAUUSD', '4150.450', at(0))).toBe(2)
    expect(liveEntryAge(taken, 'XAUUSD', '4150.450', at(30))).toBe(32)
  })

  it('says nothing once he has typed, or for another symbol, or after no price', () => {
    expect(liveEntryAge(taken, 'XAUUSD', '4150.45', at(1))).toBeNull()
    expect(liveEntryAge(taken, 'EURUSD', '4150.450', at(1))).toBeNull()
    expect(liveEntryAge({ ...taken, answer: { state: 'absent', reason: 'no-price' } }, 'XAUUSD', '', at(1))).toBeNull()
  })
})
