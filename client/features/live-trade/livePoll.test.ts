import { describe, expect, it } from 'vitest'

import type { PositionAnswer } from '../../../shared/live-position.ts'
import type { QuoteAnswer } from '../../../shared/quote.ts'
import { ageSeconds, applyReading, intervalOf, isStale, mayGoLive, nextPoll, NO_READING, POLL_OFF, positionMatches, type Poll } from './livePoll.ts'

/**
 * **The live lines' switch, interval and freshness** (FIELD-1B, D-578). Fold, delete and another day end the timer by
 * unmounting the card (`e2e/live-trade.spec.ts`); everything that decides is here.
 *
 * Red-proofs, each against this file alone: a shown tab restarting a stopped poller; «توقف» not stopping; a value below
 * 30 s accepted; stale at one interval; a failed read dropping the last quote; a failed read reported as fresh;
 * `closed` ignored; a partial close taking the button away — each turned a case below red.
 */
const ON: Poll = { state: 'on' }
const QUOTE: QuoteAnswer = { state: 'present', symbol: 'XAUUSD', price_scale: 100, bid_scaled: 415_500, ask_scaled: 415_530, age_seconds: 2, read_at: '2026-10-18T12:00:00+03:30' }
const OPEN: PositionAnswer = {
  state: 'open', symbol: 'XAUUSD', direction: 'LONG', price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: null, volume_lots_hundredths: 100, swap_minor: 0,
}
const T0 = 1_800_000_000_000

describe('the switch', () => {
  it('is off until pressed, and «توقف» stops it', () => {
    expect(POLL_OFF).toEqual({ state: 'off' })
    expect(nextPoll(POLL_OFF, 'press')).toEqual(ON)
    expect(nextPoll(ON, 'press')).toEqual({ state: 'stopped', why: 'pressed' })
  })

  it('stops on a hidden tab, and on a position MetaTrader no longer holds', () => {
    expect(nextPoll(ON, 'hidden')).toEqual({ state: 'stopped', why: 'hidden' })
    expect(nextPoll(ON, 'closed')).toEqual({ state: 'stopped', why: 'closed' })
  })

  it('a stop is a stop: nothing but his press starts it again', () => {
    const hidden = nextPoll(ON, 'hidden')
    expect(nextPoll(hidden, 'hidden')).toBe(hidden)
    expect(nextPoll(hidden, 'closed')).toBe(hidden)
    expect(nextPoll(POLL_OFF, 'hidden')).toBe(POLL_OFF)
    expect(nextPoll(hidden, 'press')).toEqual(ON)
  })
})

describe('the interval', () => {
  it('is one of 30 s, 1, 2 and 5 minutes, 30 s by default', () => {
    expect([30_000, 60_000, 120_000, 300_000].map(intervalOf)).toEqual([30_000, 60_000, 120_000, 300_000])
    expect(intervalOf('120000')).toBe(120_000)
    expect(intervalOf(null)).toBe(30_000)
  })

  it('never goes below the 30 s floor, whatever is stored', () => {
    expect([5_000, 29_999, 0, -1, '10000', 'fast', 45_000].map(intervalOf)).toEqual([30_000, 30_000, 30_000, 30_000, 30_000, 30_000, 30_000])
  })
})

describe('what one tick leaves on the card', () => {
  it('holds the quote and the position, with the quote’s own age counted on from the read', () => {
    const reading = applyReading(NO_READING, QUOTE, OPEN, T0)
    expect(reading).toEqual({ quote: { bid_scaled: 415_500, ask_scaled: 415_530, price_scale: 100 }, freshAtMs: T0, ageAtReadSeconds: 2, position: OPEN, problem: null })
    expect(ageSeconds(reading, T0 + 7_400)).toBe(9)
    expect(ageSeconds(NO_READING, T0)).toBeNull()
  })

  it('says MetaTrader cannot be reached, and keeps the last figures, when a read fails', () => {
    const before = applyReading(NO_READING, QUOTE, OPEN, T0)
    expect(applyReading(before, null, null, T0 + 30_000)).toEqual({ ...before, problem: 'unreachable' })
    expect(applyReading(before, { state: 'absent', reason: 'connector' }, { state: 'absent', reason: 'connector' }, T0 + 30_000).problem).toBe('unreachable')
    expect(applyReading(before, { state: 'absent', reason: 'terminal' }, OPEN, T0 + 30_000).problem).toBe('unreachable')
  })

  it('says it has nothing for this card — another account, a closed market — apart from an unreachable one', () => {
    expect(applyReading(NO_READING, { state: 'absent', reason: 'stale' }, OPEN, T0).problem).toBe('unavailable')
    expect(applyReading(NO_READING, QUOTE, { state: 'absent', reason: 'other-account' }, T0).problem).toBe('unavailable')
  })
})

describe('stale after two intervals with no fresh read', () => {
  const reading = applyReading(NO_READING, QUOTE, OPEN, T0)

  it('is fresh through the second interval, and stale past it', () => {
    expect(isStale(reading, T0 + 30_000, 30_000)).toBe(false)
    expect(isStale(reading, T0 + 60_000, 30_000)).toBe(false)
    expect(isStale(reading, T0 + 60_001, 30_000)).toBe(true)
    expect(isStale(reading, T0 + 200_000, 120_000)).toBe(false)
  })

  it('a failed read does not make it fresh again; the next fresh one does', () => {
    const failed = applyReading(reading, null, null, T0 + 90_000)
    expect(isStale(failed, T0 + 90_000, 30_000)).toBe(true)
    expect(isStale(applyReading(failed, QUOTE, OPEN, T0 + 95_000), T0 + 95_000, 30_000)).toBe(false)
  })

  it('has nothing to call stale before the first quote', () => {
    expect(isStale(NO_READING, T0, 30_000)).toBe(false)
  })
})

describe('which cards get the button', () => {
  const card = { mt5_position_ticket: 'POSITION:14178684', volume_lots_hundredths: 100 }

  it('an open position: no card settles it yet', () => {
    expect(mayGoLive(card, [])).toBe(true)
  })

  it('a partial close keeps it, on the volume still open; closed whole, it goes', () => {
    expect(mayGoLive(card, [{ closed_volume_lots_hundredths: 40 }])).toBe(true)
    expect(mayGoLive(card, [{ closed_volume_lots_hundredths: 40 }, { closed_volume_lots_hundredths: 60 }])).toBe(false)
  })

  it('never on a card linked to no position, with no volume, or closed by a part of unknown size', () => {
    expect(mayGoLive({ ...card, mt5_position_ticket: null }, [])).toBe(false)
    expect(mayGoLive({ ...card, volume_lots_hundredths: null }, [])).toBe(false)
    expect(mayGoLive(card, [{ closed_volume_lots_hundredths: null }])).toBe(false)
  })
})

describe('the position must be this card’s trade', () => {
  it('matches on the symbol and the side, and on nothing less', () => {
    const card = { symbol: 'XAUUSD', direction: 'LONG' as const }
    expect(positionMatches(card, OPEN)).toBe(true)
    expect(positionMatches({ ...card, symbol: 'EURUSD' }, OPEN)).toBe(false)
    expect(positionMatches({ ...card, direction: 'SHORT' }, OPEN)).toBe(false)
    expect(positionMatches({ symbol: null, direction: null }, OPEN)).toBe(false)
  })
})
