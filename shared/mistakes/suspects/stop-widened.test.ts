import { describe, expect, it } from 'vitest'

import type { TimelineTrade } from '../../level-moves/timeline.ts'
import { stopWidenedOf } from './stop-widened.ts'

/**
 * **STOP_WIDENED** (SMB7-A, D-927): the card's red «گشاد شد» rows, counted — D-571's long from 4150.00 with its stop
 * at 4140.00.
 *
 * Red-proofs, each run against this file alone: the target's level read for the stop's; the tone dropped for the bare
 * `widened` flag (a stop with no basis then counted) — each turned a case below red.
 */
const CLOSED = { close_stop_scaled: null, close_target_scaled: null }
const long: TimelineTrade = { direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, ...CLOSED }
const short: TimelineTrade = { direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 416_000, target_price_scaled: 413_000, ...CLOSED }
const move = (time: string, level: 'SL' | 'TP', to: number | null) => ({ level, broker_time: `2026-10-15T${time}`, price_scale: 100, to_scaled: to })

describe('stopWidenedOf', () => {
  it('a stop moved further into the loss is one widened step; twice is two', () => {
    expect(stopWidenedOf(long, 100, [move('12:00', 'SL', 413_500)])).toEqual({ rule: 'STOP_WIDENED', widened_steps: 1 })
    expect(stopWidenedOf(long, 100, [move('12:00', 'SL', 413_500), move('12:10', 'SL', 413_000)])).toEqual({ rule: 'STOP_WIDENED', widened_steps: 2 })
  })

  it('mirrors for a short: a higher stop is the worse side', () => {
    expect(stopWidenedOf(short, 100, [move('12:00', 'SL', 416_400)])).toEqual({ rule: 'STOP_WIDENED', widened_steps: 1 })
    expect(stopWidenedOf(short, 100, [move('12:00', 'SL', 415_500)])).toBeNull()
  })

  it('a stop only tightened, locked or put back says nothing', () => {
    expect(stopWidenedOf(long, 100, [move('12:00', 'SL', 414_500), move('12:10', 'SL', 415_370)])).toBeNull()
    expect(stopWidenedOf(long, 100, [move('12:00', 'SL', null), move('12:10', 'SL', 413_000)])).toBeNull()
  })

  it('a target pushed out is never read — the rule is the stop’s', () => {
    expect(stopWidenedOf(long, 100, [move('12:00', 'TP', 418_000)])).toBeNull()
  })

  it('the pair at close counts as the card draws it: a stop the recorder missed, wider at the close', () => {
    expect(stopWidenedOf({ ...long, close_stop_scaled: 413_200 }, 100, [])).toEqual({ rule: 'STOP_WIDENED', widened_steps: 1 })
  })

  it('cannot be judged, so says nothing: no stop when set (no R, no red row), no scale, no move', () => {
    // The second move is away from the first, so the bare `widened` flag is set — but with no basis the card draws no red.
    expect(stopWidenedOf({ ...long, stop_price_scaled: null }, 100, [move('12:00', 'SL', 413_500), move('12:10', 'SL', 413_000)])).toBeNull()
    expect(stopWidenedOf(long, null, [move('12:00', 'SL', 413_500)])).toBeNull()
    expect(stopWidenedOf(long, 100, [])).toBeNull()
  })
})
