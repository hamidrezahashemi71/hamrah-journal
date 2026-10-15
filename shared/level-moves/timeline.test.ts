import { describe, expect, it } from 'vitest'

import { recorderEvents } from '../stops/recorder-file.ts'
import { RECORDER_96938_20261015 } from './fixtures-96938.ts'
import { levelMoves } from './moves.ts'
import { levelTimeline, type TimelineTrade } from './timeline.ts'

/**
 * **A position's stop and target, step by step, in R** (STOP-HIST-1). Red-proofs, each run against this file alone: R
 * not signed for a short; the restated first line kept; the gap step not added; the gap step added when the close
 * equals the last move.
 */
const OPEN = { close_stop_scaled: null, close_target_scaled: null }
const long: TimelineTrade = { direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, ...OPEN }
const short: TimelineTrade = { direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 416_000, target_price_scaled: 413_000, ...OPEN }
const move = (time: string, level: 'SL' | 'TP', to: number | null, scale = 100) => ({ level, broker_time: `2026-10-15T${time}`, price_scale: scale, to_scaled: to })
const brief = (steps: ReturnType<typeof levelTimeline>) => steps.map((step) => [step.price_scaled, step.r_hundredths, step.widened_by_r_hundredths, step.gap])

describe('levelTimeline', () => {
  it('gives each stop step its level in R for a long: −1R initial, breakeven, then locking +0.37R', () => {
    const steps = levelTimeline({ trade: long, priceScale: 100, level: 'SL', moves: [move('12:31:00', 'SL', 415_000), move('13:05:00', 'SL', 415_370)] })
    expect(brief(steps)).toEqual([[414_000, -100, null, false], [415_000, 0, null, false], [415_370, 37, null, false]])
    expect(steps.map((step) => step.broker_time)).toEqual([null, '2026-10-15T12:31:00', '2026-10-15T13:05:00'])
    expect(steps[0]?.initial).toBe(true)
  })

  it('mirrors for a short: a lower stop is the one locking profit', () => {
    const steps = levelTimeline({ trade: short, priceScale: 100, level: 'SL', moves: [move('12:31:00', 'SL', 414_630)] })
    expect(brief(steps)).toEqual([[416_000, -100, null, false], [414_630, 37, null, false]])
  })

  it('marks a stop moved away from the entry as widened, with how far in R — long and short', () => {
    const away = levelTimeline({ trade: long, priceScale: 100, level: 'SL', moves: [move('12:00:00', 'SL', 413_800)] })
    expect(away[1]).toMatchObject({ widened: true, widened_by_r_hundredths: -20, r_hundredths: -120 })
    const awayShort = levelTimeline({ trade: short, priceScale: 100, level: 'SL', moves: [move('12:00:00', 'SL', 416_200)] })
    expect(awayShort[1]).toMatchObject({ widened: true, widened_by_r_hundredths: -20 })
    const toward = levelTimeline({ trade: long, priceScale: 100, level: 'SL', moves: [move('12:00:00', 'SL', 414_500)] })
    expect(toward[1]).toMatchObject({ widened: false, widened_by_r_hundredths: null })
  })

  it('reads the target the same way: its level in R, and a target pushed further out as away from the entry', () => {
    const steps = levelTimeline({ trade: long, priceScale: 100, level: 'TP', moves: [move('12:00:00', 'TP', 417_200), move('12:10:00', 'TP', 416_500)] })
    expect(brief(steps)).toEqual([[417_000, 200, null, false], [417_200, 220, 20, false], [416_500, 150, null, false]])
    expect(steps.map((step) => step.widened)).toEqual([false, true, false])
  })

  it('drops a first line that only restates the initial stop, and a removal is neither widened nor a level in R', () => {
    const steps = levelTimeline({ trade: long, priceScale: 100, level: 'SL', moves: [move('12:00:00', 'SL', 414_000), move('12:05:00', 'SL', null)] })
    expect(brief(steps)).toEqual([[414_000, -100, null, false], [null, null, null, false]])
    expect(steps[1]?.widened).toBe(false)
  })

  it('says no R without an initial stop, and still lists the prices', () => {
    const steps = levelTimeline({ trade: { ...long, stop_price_scaled: null }, priceScale: 100, level: 'SL', moves: [move('12:00:00', 'SL', 414_500)] })
    expect(brief(steps)).toEqual([[null, null, null, false], [414_500, null, null, false]])
  })

  it('holds the pair at close equal to the last move when the recorder saw everything — his real file', () => {
    const trade: TimelineTrade = { direction: 'LONG', entry_price_scaled: 4_152_000, stop_price_scaled: 4_145_541, target_price_scaled: 4_161_703, close_stop_scaled: 4_148_284, close_target_scaled: 4_160_158 }
    const moves = levelMoves({ events: recorderEvents(RECORDER_96938_20261015), login: 96_938, scaleOf: () => 1000 })
    for (const level of ['SL', 'TP'] as const) {
      const steps = levelTimeline({ trade, priceScale: 1000, level, moves })
      expect(steps.some((step) => step.gap)).toBe(false)
      expect(steps.at(-1)?.price_scaled).toBe(level === 'SL' ? trade.close_stop_scaled : trade.close_target_scaled)
    }
    // The 12:10:01 line is the first that says 4148.284; the TP's first line restates the initial target and drops out.
    expect(levelTimeline({ trade, priceScale: 1000, level: 'SL', moves }).map((step) => step.broker_time)).toEqual([null, '2026-10-15T12:10:01'])
    expect(levelTimeline({ trade, priceScale: 1000, level: 'TP', moves }).map((step) => step.broker_time)).toEqual([null, '2026-10-15T12:38:40', '2026-10-15T12:43:32'])
  })

  it('lets the pair at close have the last word when the recorder missed a move: a gap step with no time', () => {
    const closed = { ...long, close_stop_scaled: 415_500 }
    const steps = levelTimeline({ trade: closed, priceScale: 100, level: 'SL', moves: [move('12:00:00', 'SL', 415_000)] })
    expect(brief(steps)).toEqual([[414_000, -100, null, false], [415_000, 0, null, false], [415_500, 50, null, true]])
    expect(steps.at(-1)?.broker_time).toBeNull()
    // No move stored at all, and the stop at close is not the initial one: the gap says so too.
    expect(brief(levelTimeline({ trade: closed, priceScale: 100, level: 'SL', moves: [] })).at(-1)).toEqual([415_500, 50, null, true])
  })

  it('reads a move stored at another scale only when it is exact', () => {
    const steps = levelTimeline({ trade: long, priceScale: 100, level: 'SL', moves: [move('12:00:00', 'SL', 4_145_000, 1000), move('12:01:00', 'SL', 4_145_501, 1000)] })
    expect(steps.map((step) => step.price_scaled)).toEqual([414_000, 414_500])
  })
})
