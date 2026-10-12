import { describe, expect, it } from 'vitest'

import { excursionOf, excursionWindow, tradeExcursion, type ExcursionBar, type ExcursionDeal, type ExcursionTrade } from './excursion.ts'

/**
 * **A closed position's furthest price for and against it** (EXIT-PRICE part 2, D-474 …) — the reading, and what the
 * outcome line derives from it.
 *
 * Every figure below is worked by hand in its comment. The prices are gold's, two decimals: `416048` is 4160.48.
 *
 * Red-proofs, each run against this file alone: the entry-minute bar let in (`from` without its `+ 60`); the fills
 * left out of the extremes; a sell given a buy's extremes; the average exit unweighted; the bars' window check left
 * out; efficiency divided by the stop distance in place of the favourable move.
 */

/** 2026-10-06 11:35:00 on the broker's clock — a minute boundary. */
const T = 1791286500
const at = (minute: number, second = 0): number => T + 60 * minute + second

const deal = (entry: ExcursionDeal['entry'], price_scaled: number, volume_lots_hundredths: number, broker_time_unix: number): ExcursionDeal =>
  ({ entry, price_scale: 100, price_scaled, volume_lots_hundredths, broker_time_unix })
const bar = (minute: number, high_scaled: number, low_scaled: number): ExcursionBar => ({ time: at(minute), high_scaled, low_scaled })
const read = (...bars: ExcursionBar[]) => ({ price_scale: 100, bars })

/** In at 4160.00 at 11:35:33, out at 4163.00 at 11:40:10. Whole minutes between: 11:36 … 11:39. */
const IN = deal('IN', 416_000, 10, at(0, 33))
const OUT = deal('OUT', 416_300, 10, at(5, 10))
const BARS = [bar(1, 416_120, 415_985), bar(2, 416_768, 416_010), bar(3, 416_540, 415_693), bar(4, 416_400, 416_150)]

describe('the window', () => {
  it('is the whole minutes strictly between the entry minute and the final-exit minute', () => {
    expect(excursionWindow([IN, OUT])).toEqual({ state: 'bars', from: at(1), to: at(4) })
  })

  it('is one minute when exactly one whole minute lies between', () => {
    expect(excursionWindow([IN, deal('OUT', 416_300, 10, at(2, 0))])).toEqual({ state: 'bars', from: at(1), to: at(1) })
  })

  it.each([
    ['the same minute', at(0, 59)],
    ['the next minute', at(1, 59)],
  ])('asks for no bars when the exit is in %s', (_label, closed) => {
    expect(excursionWindow([IN, deal('OUT', 416_300, 10, closed)])).toEqual({ state: 'fills-only' })
  })

  it('runs to the LAST exit of a position closed in parts, and from its FIRST opening', () => {
    const deals = [IN, deal('IN', 416_100, 5, at(2, 5)), deal('OUT', 416_200, 5, at(3, 0)), deal('OUT_BY', 416_500, 10, at(9, 30))]
    expect(excursionWindow(deals)).toEqual({ state: 'bars', from: at(1), to: at(8) })
  })

  it.each([
    ['no closing deal', [IN]],
    ['a partial close', [IN, deal('OUT', 416_300, 4, at(5))]],
    ['closes that do not cover a scale-in', [IN, deal('IN', 416_100, 5, at(1)), deal('OUT', 416_300, 10, at(5))]],
  ])('is still-open with %s', (_label, deals) => {
    expect(excursionWindow(deals)).toEqual({ state: 'cannot', reason: 'still-open' })
  })

  it('refuses a position closed for more than the openings in hand: one of its openings was not read', () => {
    expect(excursionWindow([deal('IN', 416_100, 5, at(2)), deal('OUT', 416_300, 10, at(5))])).toEqual({ state: 'cannot', reason: 'no-opening-deal' })
  })

  it('cannot say without the opening deal: the history read did not reach the entry', () => {
    expect(excursionWindow([OUT])).toEqual({ state: 'cannot', reason: 'no-opening-deal' })
    expect(excursionWindow([])).toEqual({ state: 'cannot', reason: 'no-opening-deal' })
  })

  it('refuses a reversal rather than deciding which side of it this position is', () => {
    expect(excursionWindow([IN, deal('INOUT', 416_300, 20, at(5))])).toEqual({ state: 'cannot', reason: 'unsupported-deal' })
  })
})

describe('the reading', () => {
  it('a buy: the highest high for him, the lowest low against him, and where he got out', () => {
    expect(excursionOf({ direction: 'LONG', priceScale: 100, deals: [IN, OUT], bars: read(...BARS) })).toEqual({
      ok: true,
      facts: { mfe_price_scaled: 416_768, mae_price_scaled: 415_693, avg_exit_price_scaled: 416_300, excursion_timeframe: 'M1' },
    })
  })

  it('a sell: the same bars, the other way round', () => {
    const sold = [deal('IN', 416_000, 10, at(0, 33)), deal('OUT', 415_800, 10, at(5, 10))]
    expect(excursionOf({ direction: 'SHORT', priceScale: 100, deals: sold, bars: read(...BARS) })).toEqual({
      ok: true,
      facts: { mfe_price_scaled: 415_693, mae_price_scaled: 416_768, avg_exit_price_scaled: 415_800, excursion_timeframe: 'M1' },
    })
  })

  /**
   * The owner's ruling on sells. The bid never rose above 4161.40, but his stop was filled on the ask at 4162.05 — an
   * exact figure, his own. Left out, a stopped-out sell would show it lost less than it did.
   */
  it('counts the fills as points: a sell stopped on the ask shows the fill, not the bid bar under it', () => {
    const sold = [deal('IN', 416_000, 10, at(0, 33)), deal('OUT', 416_205, 10, at(5, 10))]
    const quiet = read(bar(1, 416_090, 415_950), bar(2, 416_140, 415_990))
    expect(excursionOf({ direction: 'SHORT', priceScale: 100, deals: sold, bars: quiet })).toMatchObject({
      facts: { mae_price_scaled: 416_205, mfe_price_scaled: 415_950 },
    })
  })

  it('a trade that only ever lost has its entry as the best it saw', () => {
    const lost = [IN, deal('OUT', 415_500, 10, at(5, 10))]
    const down = read(bar(1, 415_990, 415_800), bar(2, 415_900, 415_520))
    expect(excursionOf({ direction: 'LONG', priceScale: 100, deals: lost, bars: down })).toMatchObject({
      facts: { mfe_price_scaled: 416_000, mae_price_scaled: 415_500 },
    })
  })

  it('reads a position held for months: more bars than a function call takes arguments', () => {
    const held = [IN, deal('OUT', 416_300, 10, at(200_001, 10))]
    const many = Array.from({ length: 200_000 }, (_unused, minute) => bar(minute + 1, 416_100 + (minute === 150_000 ? 900 : 0), 415_900))
    expect(excursionOf({ direction: 'LONG', priceScale: 100, deals: held, bars: { price_scale: 100, bars: many } })).toMatchObject({ ok: true, facts: { mfe_price_scaled: 417_000, mae_price_scaled: 415_900 } })
  })

  it('opened and closed within a minute: the fills, and no bar asked for or needed', () => {
    const quick = [IN, deal('OUT', 416_045, 10, at(0, 44))]
    expect(excursionOf({ direction: 'LONG', priceScale: 100, deals: quick, bars: null })).toEqual({
      ok: true,
      facts: { mfe_price_scaled: 416_045, mae_price_scaled: 416_000, avg_exit_price_scaled: 416_045, excursion_timeframe: 'M1' },
    })
  })

  /**
   * 0.10 lot in at 4160.00; 0.06 out at 4163.00 and 0.04 out at 4161.00.
   * (416300 × 6 + 416100 × 4) ÷ 10 = (2497800 + 1664400) ÷ 10 = 416220 — not the plain mean, 416200.
   */
  it('weights the average exit by the volume each close took', () => {
    const parts = [IN, deal('OUT', 416_300, 6, at(3, 0)), deal('OUT', 416_100, 4, at(5, 10))]
    expect(excursionOf({ direction: 'LONG', priceScale: 100, deals: parts, bars: read(...BARS) })).toMatchObject({ facts: { avg_exit_price_scaled: 416_220 } })
  })

  /** 0.03 lot: 0.02 out at 4163.00, 0.01 out at 4161.01 → (832600 + 416101) ÷ 3 = 416233.67 → 416234. */
  it('rounds an average exit that lands between two prices to the nearer one', () => {
    const parts = [deal('IN', 416_000, 3, at(0, 33)), deal('OUT', 416_300, 2, at(3, 0)), deal('OUT', 416_101, 1, at(5, 10))]
    expect(excursionOf({ direction: 'LONG', priceScale: 100, deals: parts, bars: read(...BARS) })).toMatchObject({ facts: { avg_exit_price_scaled: 416_234 } })
  })

  it.each([
    ['still-open', { deals: [IN], bars: read(...BARS) }],
    ['no-bars', { deals: [IN, OUT], bars: null }],
    ['no-bars', { deals: [IN, OUT], bars: read() }],
    ['scale-differs', { deals: [IN, { ...OUT, price_scale: 1000 }], bars: read(...BARS) }],
    ['scale-differs', { deals: [IN, OUT], bars: { price_scale: 1000, bars: BARS } }],
    // The entry minute's own bar, and the exit minute's: outside what was asked, so the whole answer is refused.
    ['bar-outside-window', { deals: [IN, OUT], bars: read(bar(0, 416_900, 415_000), ...BARS) }],
    ['bar-outside-window', { deals: [IN, OUT], bars: read(...BARS, bar(5, 416_900, 415_000)) }],
    // A bound misread by hours: bars from another part of the day.
    ['bar-outside-window', { deals: [IN, OUT], bars: read(bar(211, 416_120, 415_985)) }],
  ] as const)('gives no reading, and says %s', (reason, more) => {
    expect(excursionOf({ direction: 'LONG', priceScale: 100, ...more })).toEqual({ ok: false, reason })
  })
})

describe('what the outcome line derives', () => {
  /** Long from 4160.00, stop when set 4155.00 (5.00 away). Best 4167.68, worst 4156.93, out at 4163.00 on average. */
  const TRADE: ExcursionTrade = {
    direction: 'LONG', entry_price_scaled: 416_000, stop_price_scaled: 415_500,
    mfe_price_scaled: 416_768, mae_price_scaled: 415_693, avg_exit_price_scaled: 416_300,
  }

  /**
   * MFE 7.68 → 768 × 100 ÷ 500 = 153.6 → 1.54 R. MAE −3.07 → 307 × 100 ÷ 500 = 61.4 → −0.61 R.
   * Efficiency: realised 3.00 of 7.68 → 300 × 10000 ÷ 768 = 3906.25 → 39.06%.
   */
  it('a buy: moves signed in his favour, both in R, and the share of the move he kept', () => {
    expect(tradeExcursion(TRADE)).toEqual({
      mfe_move_scaled: 768, mae_move_scaled: -307, mfe_r_hundredths: 154, mae_r_hundredths: -61, exit_efficiency_bp: 3906,
    })
  })

  /** Short from 4160.00, stop 4165.00. Best 4152.00 (+8.00, 1.60 R), worst 4162.50 (−2.50, −0.50 R), out 4156.40 (+3.60 → 45%). */
  it('a sell: lower is for him', () => {
    expect(tradeExcursion({
      direction: 'SHORT', entry_price_scaled: 416_000, stop_price_scaled: 416_500,
      mfe_price_scaled: 415_200, mae_price_scaled: 416_250, avg_exit_price_scaled: 415_640,
    })).toEqual({ mfe_move_scaled: 800, mae_move_scaled: -250, mfe_r_hundredths: 160, mae_r_hundredths: -50, exit_efficiency_bp: 4500 })
  })

  it('no stop when set: the moves, and no R', () => {
    expect(tradeExcursion({ ...TRADE, stop_price_scaled: null })).toEqual({
      mfe_move_scaled: 768, mae_move_scaled: -307, mfe_r_hundredths: null, mae_r_hundredths: null, exit_efficiency_bp: 3906,
    })
  })

  it('a stop at the entry is no distance to divide by: no R, not an infinite one', () => {
    expect(tradeExcursion({ ...TRADE, stop_price_scaled: 416_000 })).toMatchObject({ mfe_r_hundredths: null, mae_r_hundredths: null })
  })

  /** Stopped at 4155.00 after reaching 4162.00: realised −5.00 of a 2.00 favourable move → −250%. */
  it('a loss after going his way is a negative efficiency', () => {
    expect(tradeExcursion({ ...TRADE, mfe_price_scaled: 416_200, mae_price_scaled: 415_500, avg_exit_price_scaled: 415_500 })).toMatchObject({
      mae_r_hundredths: -100, exit_efficiency_bp: -25_000,
    })
  })

  it('out at the very top is 100%, and out at the entry is 0% — unsigned', () => {
    expect(tradeExcursion({ ...TRADE, avg_exit_price_scaled: 416_768 })?.exit_efficiency_bp).toBe(10_000)
    const flat = tradeExcursion({ ...TRADE, avg_exit_price_scaled: 416_000 })?.exit_efficiency_bp
    expect(Object.is(flat, 0)).toBe(true)
  })

  it('never went his way: no efficiency — null, never zero — and an adverse move of exactly nothing is 0, not −0', () => {
    const never = tradeExcursion({ ...TRADE, mfe_price_scaled: 416_000, mae_price_scaled: 416_000, avg_exit_price_scaled: 416_000 })
    expect(never).toEqual({ mfe_move_scaled: 0, mae_move_scaled: 0, mfe_r_hundredths: 0, mae_r_hundredths: 0, exit_efficiency_bp: null })
    expect(Object.is(never?.mae_r_hundredths, 0)).toBe(true)
  })

  it('follows a correction of the entry or the stop, because the levels are what is stored', () => {
    // He corrects the entry to 4161.00 and the stop to 4157.00 (4.00 away): 6.68 → 1.67 R; −4.07 → −1.02 R.
    expect(tradeExcursion({ ...TRADE, entry_price_scaled: 416_100, stop_price_scaled: 415_700 })).toMatchObject({
      mfe_move_scaled: 668, mae_move_scaled: -407, mfe_r_hundredths: 167, mae_r_hundredths: -102,
    })
  })

  it.each([
    ['no reading', { mfe_price_scaled: null, mae_price_scaled: null, avg_exit_price_scaled: null }],
    ['no entry', { entry_price_scaled: null }],
    ['no direction', { direction: null }],
  ])('is null with %s', (_label, more) => {
    expect(tradeExcursion({ ...TRADE, ...more })).toBeNull()
  })
})
