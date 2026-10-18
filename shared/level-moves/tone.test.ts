import { describe, expect, it } from 'vitest'

import { levelTimeline, type TimelineTrade } from './timeline.ts'
import { stepR, stepTone } from './tone.ts'

/**
 * **One tone per step, for the card's history and the feed box alike** (D-571's fixtures, FIELD-1G D-621). Red-proofs,
 * each run against this file alone: a lock left plain; «کمتر شد» on a stop put back after a removal; a pushed-out
 * target not red.
 */
const OPEN = { close_stop_scaled: null, close_target_scaled: null }
const long: TimelineTrade = { direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, ...OPEN }
const short: TimelineTrade = { direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 416_000, target_price_scaled: 413_000, ...OPEN }
const move = (time: string, level: 'SL' | 'TP', to: number | null) => ({ level, broker_time: `2026-10-15T${time}`, price_scale: 100, to_scaled: to })
const tones = (trade: TimelineTrade, level: 'SL' | 'TP', moves: ReturnType<typeof move>[]) => {
  const steps = levelTimeline({ trade, priceScale: 100, level, moves })
  return steps.map((step, index) => stepTone(step, steps[index - 1], level))
}

describe('stepTone', () => {
  it('a long’s stop: none initially, «کمتر شد» toward the entry, plain at it, locked past it, widened away', () => {
    const moves = [move('12:00', 'SL', 414_500), move('12:10', 'SL', 415_000), move('12:20', 'SL', 415_370), move('12:30', 'SL', 414_800)]
    expect(tones(long, 'SL', moves)).toEqual([null, 'reduced', 'plain', 'locked', 'widened'])
  })

  it('mirrors for a short', () => {
    expect(tones(short, 'SL', [move('12:00', 'SL', 415_500), move('12:10', 'SL', 414_630), move('12:20', 'SL', 416_200)])).toEqual([null, 'reduced', 'locked', 'widened'])
  })

  it('a target pushed out is widened — the red stays on a target (§67 Q1) — and pulled in is plain', () => {
    expect(tones(long, 'TP', [move('12:00', 'TP', 417_200), move('12:10', 'TP', 416_500)])).toEqual([null, 'widened', 'plain'])
  })

  it('a removal has no tone, and a stop put back after it moved from nothing — never «کمتر شد»', () => {
    expect(tones(long, 'SL', [move('12:00', 'SL', null), move('12:10', 'SL', 414_500)])).toEqual([null, null, 'plain'])
  })

  it('no initial stop, no R, no tone', () => {
    expect(tones({ ...long, stop_price_scaled: null }, 'SL', [move('12:00', 'SL', 414_500)])).toEqual([null, null])
  })

  it('prints how far a widening moved, otherwise the level', () => {
    const steps = levelTimeline({ trade: long, priceScale: 100, level: 'SL', moves: [move('12:00', 'SL', 413_800), move('12:10', 'SL', 415_370)] })
    expect(steps.map((step, index) => stepR(step, stepTone(step, steps[index - 1], 'SL')))).toEqual([null, -20, 37])
  })
})
