import { describe, expect, it } from 'vitest'

import { brokerDayStart, DAY_SECONDS } from './broker-day.ts'
import type { ExcursionBar } from './excursion.ts'
import { hypoOutcomeOf, hypoWindow, type HypoPlan, type HypoWindow } from './hypo-outcome.ts'

/**
 * **What a missed plan would have done** (GREEN-3 B, D-684) — by the day's M1 bars, entry first, then the first touch,
 * never guessed. Gold, two decimals: `416000` is 4160.00.
 *
 * Red-proofs, each run against this file alone: the entry-first rule left out (a target before the entry counted); the
 * entry bar's levels judged in it rather than AMBIGUOUS; the both-in-one-bar check after the target check; a SHORT
 * given a LONG's touches; NEITHER said before the day is over; the bars' window check left out.
 */

/** 2026-10-21 10:28:00 on the broker's clock — a minute boundary; the plan was written at 10:28:20. */
const T = 1792578480
const at = (minute: number, second = 0): number => T + 60 * minute + second
const WRITTEN = at(0, 20)
const DAY_END = brokerDayStart(T) + DAY_SECONDS

const bar = (minute: number, high_scaled: number, low_scaled: number): ExcursionBar => ({ time: at(minute), high_scaled, low_scaled })
const read = (...bars: ExcursionBar[]) => ({ price_scale: 100, bars })

/** Sell limit at 4160.00, stop 4165.00, target 4150.00. */
const SHORT: HypoPlan = { direction: 'SHORT', entry_price_scaled: 416_000, stop_price_scaled: 416_500, target_price_scaled: 415_000 }
/** Buy limit at 4160.00, stop 4155.00, target 4170.00. */
const LONG: HypoPlan = { direction: 'LONG', entry_price_scaled: 416_000, stop_price_scaled: 415_500, target_price_scaled: 417_000 }

const OPEN: HypoWindow = { from: at(1), to: at(30), closed: false }
const OVER: HypoWindow = { ...OPEN, closed: true }
const verdict = (plan: HypoPlan, window: HypoWindow, ...bars: ExcursionBar[]) => hypoOutcomeOf({ plan, priceScale: 100, window, bars: read(...bars) })

describe('the window', () => {
  it('runs from the minute after the plan’s to the minute before now’s, while the day runs', () => {
    expect(hypoWindow(WRITTEN, at(10, 45))).toEqual({ from: at(1), to: at(9), closed: false })
  })

  it('runs to the day’s last minute once the broker day is over, and says so', () => {
    expect(hypoWindow(WRITTEN, DAY_END)).toEqual({ from: at(1), to: DAY_END - 60, closed: true })
    expect(hypoWindow(WRITTEN, DAY_END + 3 * DAY_SECONDS)).toEqual({ from: at(1), to: DAY_END - 60, closed: true })
  })

  it('is still open one second before the day ends', () => {
    expect(hypoWindow(WRITTEN, DAY_END - 1)).toEqual({ from: at(1), to: DAY_END - 120, closed: false })
  })

  it('has no whole minute yet a minute after the plan, nor for a plan written in the day’s last minute', () => {
    expect(hypoWindow(WRITTEN, at(1, 59))).toBeNull()
    expect(hypoWindow(DAY_END - 30, DAY_END + 600)).toBeNull()
  })
})

describe('the verdict, entry first', () => {
  it('is TARGET when, after the entry is touched, the target is touched first', () => {
    // 10:29 below the entry; 10:30 reaches 4160.20 — in; 10:31 falls to 4149.90 — the target.
    expect(verdict(SHORT, OPEN, bar(1, 415_900, 415_700), bar(2, 416_020, 415_950), bar(3, 415_960, 414_990)))
      .toEqual({ ok: true, outcome: 'TARGET', bar_time: at(3) })
  })

  it('is STOP when the stop is touched first', () => {
    expect(verdict(SHORT, OPEN, bar(1, 416_010, 415_900), bar(2, 416_300, 415_950), bar(3, 416_520, 416_100)))
      .toEqual({ ok: true, outcome: 'STOP', bar_time: at(3) })
  })

  it('does not count a target touched before the entry', () => {
    // 10:29 reaches the short's target from below the entry — never in; 10:30 in; 10:31 the stop.
    expect(verdict(SHORT, OPEN, bar(1, 415_800, 414_900), bar(2, 416_050, 415_800), bar(3, 416_600, 416_000)))
      .toEqual({ ok: true, outcome: 'STOP', bar_time: at(3) })
  })

  it('is NEITHER when the entry is never reached and the day is over', () => {
    expect(verdict(SHORT, OVER, bar(1, 415_800, 414_900), bar(2, 415_900, 415_100))).toEqual({ ok: true, outcome: 'NEITHER', bar_time: at(30) })
  })

  it('is NEITHER when in, the day is over, and neither level was touched', () => {
    expect(verdict(LONG, OVER, bar(1, 416_100, 415_990), bar(2, 416_500, 415_800))).toEqual({ ok: true, outcome: 'NEITHER', bar_time: at(30) })
  })

  it('takes a gap through the entry as in, at that bar’s open — and judges the bar’s own levels', () => {
    // LONG limit 4160.00: 10:29 entirely above it, 10:30 entirely below (4159.00 … 4154.00) — through it, and the stop.
    expect(verdict(LONG, OPEN, bar(1, 416_300, 416_100), bar(2, 415_900, 415_400))).toEqual({ ok: true, outcome: 'STOP', bar_time: at(2) })
  })

  it('mirrors a LONG’s touches', () => {
    expect(verdict(LONG, OPEN, bar(1, 416_200, 415_950), bar(2, 417_000, 416_100))).toEqual({ ok: true, outcome: 'TARGET', bar_time: at(2) })
  })
})

describe('never guessed', () => {
  it('is AMBIGUOUS when one bar holds both the target and the stop', () => {
    expect(verdict(SHORT, OPEN, bar(1, 416_010, 415_900), bar(2, 416_600, 414_900))).toEqual({ ok: true, outcome: 'AMBIGUOUS', bar_time: at(2) })
  })

  it('is AMBIGUOUS when the bar that reaches the entry also reaches a level', () => {
    expect(verdict(SHORT, OPEN, bar(1, 415_900, 415_700), bar(2, 416_100, 414_950))).toEqual({ ok: true, outcome: 'AMBIGUOUS', bar_time: at(2) })
    expect(verdict(LONG, OPEN, bar(1, 416_200, 416_100), bar(2, 416_050, 415_500))).toEqual({ ok: true, outcome: 'AMBIGUOUS', bar_time: at(2) })
  })
})

describe('no verdict', () => {
  it('is never NEITHER without bars — none returned, or no reading at all', () => {
    expect(verdict(SHORT, OVER)).toEqual({ ok: false, reason: 'no-bars' })
    expect(hypoOutcomeOf({ plan: SHORT, priceScale: 100, window: OVER, bars: null })).toEqual({ ok: false, reason: 'no-bars' })
  })

  it('stays undecided while the day runs and nothing has been touched', () => {
    expect(verdict(SHORT, OPEN, bar(1, 416_010, 415_900), bar(2, 416_200, 415_800))).toEqual({ ok: false, reason: 'undecided' })
  })

  it('refuses bars outside the window and bars in another scale', () => {
    expect(verdict(SHORT, OPEN, bar(0, 416_010, 415_900))).toEqual({ ok: false, reason: 'bar-outside-window' })
    expect(verdict(SHORT, OPEN, bar(31, 416_010, 415_900))).toEqual({ ok: false, reason: 'bar-outside-window' })
    expect(hypoOutcomeOf({ plan: SHORT, priceScale: 1000, window: OPEN, bars: read(bar(1, 416_010, 415_900)) })).toEqual({ ok: false, reason: 'scale-differs' })
  })

  it.each([
    ['no direction', { ...SHORT, direction: null }],
    ['no stop', { ...SHORT, stop_price_scaled: null }],
    ['no target', { ...SHORT, target_price_scaled: null }],
    ['no entry', { ...LONG, entry_price_scaled: null }],
    ['a LONG with its stop above its entry', { ...LONG, stop_price_scaled: 416_500 }],
    ['a SHORT with its target above its entry', { ...SHORT, target_price_scaled: 416_200 }],
  ] as const)('reads nothing with %s', (_label, plan) => {
    expect(verdict(plan, OVER, bar(1, 416_010, 415_900))).toEqual({ ok: false, reason: 'no-levels' })
  })
})
