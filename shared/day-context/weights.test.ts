import { describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS } from '../schemas/guard-settings.ts'
import { composeWeightBp, ctxWeightBp, drawdownWeightBp, newsWeight, sizeWeight, weightedRiskBp } from './weights.ts'

/** His v1 rule (CTX-1 item 3), hand-written: with 1.00 · range 0.75 · against 0.50 · near the news 0.50 · in drawdown 0.50. */
describe('ctxWeightBp', () => {
  it.each([
    { alignment: 'WITH', bp: 10_000 },
    { alignment: 'RANGE', bp: 7_500 },
    { alignment: 'AGAINST', bp: 5_000 },
    { alignment: 'UNSET', bp: 10_000 },
  ] as const)('$alignment weighs $bp bp by default', ({ alignment, bp }) => {
    expect(ctxWeightBp(alignment, DEFAULT_GUARD_SETTINGS)).toBe(bp)
  })

  it('reads his own weights, not the defaults', () => {
    expect(ctxWeightBp('AGAINST', { ...DEFAULT_GUARD_SETTINGS, ctx_against_bp: 3_000 })).toBe(3_000)
  })
})

describe('newsWeight', () => {
  it('halves XAUUSD with a USD release in the window', () => {
    expect(newsWeight('XAUUSD', ['USD'], DEFAULT_GUARD_SETTINGS)).toEqual({ state: 'event', bp: 5_000, currencies: ['USD'] })
  })
  it('names only the symbol\'s own currencies', () => {
    expect(newsWeight('EURUSD', ['EUR', 'GBP'], DEFAULT_GUARD_SETTINGS)).toEqual({ state: 'event', bp: 5_000, currencies: ['EUR'] })
  })
  it('is 1.00 when the releases are on currencies the symbol does not have', () => {
    expect(newsWeight('XAUUSD', ['EUR'], DEFAULT_GUARD_SETTINGS)).toEqual({ state: 'none', bp: 10_000 })
  })
  it('is 1.00 and «نامعلوم» when the calendar is unknown (owner\'s ruling)', () => {
    expect(newsWeight('XAUUSD', null, DEFAULT_GUARD_SETTINGS)).toEqual({ state: 'unknown', bp: 10_000 })
  })
})

describe('drawdownWeightBp — rule 15c reused', () => {
  it('is 0.50 in an active drawdown and 1.00 otherwise', () => {
    expect(drawdownWeightBp(true)).toBe(5_000)
    expect(drawdownWeightBp(false)).toBe(10_000)
  })
})

describe('composeWeightBp', () => {
  it.each([
    { factors: [10_000, 10_000, 10_000], w: 10_000 },
    { factors: [5_000, 5_000, 10_000], w: 2_500 }, // against, near the news
    { factors: [7_500, 5_000, 5_000], w: 1_875 }, // range, news, drawdown: 0.75 × 0.5 × 0.5
    { factors: [7_500, 5_000], w: 3_750 },
    { factors: [3_333, 3_333], w: 1_110 }, // 3333 → 1110.8889, floored
    { factors: [], w: 10_000 },
  ])('$factors → $w', ({ factors, w }) => {
    expect(composeWeightBp(factors)).toBe(w)
  })
})

describe('weightedRiskBp — «ریسک پایه 1.00%» → «ریسک وزنی 0.50%»', () => {
  it.each([
    { base: 100, w: 5_000, weighted: 50 },
    { base: 100, w: 2_500, weighted: 25 },
    { base: 100, w: 1_875, weighted: 18 }, // 18.75, floored
    { base: 150, w: 10_000, weighted: 150 },
  ])('$base bp × $w → $weighted bp', ({ base, w, weighted }) => {
    expect(weightedRiskBp(base, w)).toBe(weighted)
  })
})

/**
 * Every term, both sizers (owner's rulings, 2026-10-14): the calculator applies 15c as w_dd; the panel's per-trade
 * limit already holds it, so there it is shown and left out — never twice. Unknown news and drawdown are 1.00.
 */
describe('sizeWeight', () => {
  const base = { symbol: 'XAUUSD', settings: DEFAULT_GUARD_SETTINGS, newsActive: [] as string[], drawdownActive: false }
  it('is 1.00 with the context, no news, no drawdown', () => {
    expect(sizeWeight({ ...base, alignment: 'WITH', drawdown: 'here' }).applied_bp).toBe(10_000)
  })
  it('is 0.25 against the context near USD news (0.50 × 0.50)', () => {
    expect(sizeWeight({ ...base, alignment: 'AGAINST', newsActive: ['USD'], drawdown: 'here' }).applied_bp).toBe(2_500)
  })
  it('applies the drawdown in the calculator: range × drawdown = 0.375', () => {
    const w = sizeWeight({ ...base, alignment: 'RANGE', drawdownActive: true, drawdown: 'here' })
    expect(w.drawdown).toEqual({ state: 'on', bp: 5_000 })
    expect(w.applied_bp).toBe(3_750)
  })
  it('shows the drawdown in the panel and leaves it out of the product', () => {
    const w = sizeWeight({ ...base, alignment: 'RANGE', drawdownActive: true, drawdown: 'in-limit' })
    expect(w.drawdown).toEqual({ state: 'inside', bp: 5_000 })
    expect(w.applied_bp).toBe(7_500)
  })
  it('says unknown, and weighs 1.00, when the guard has not read the news or the drawdown', () => {
    const w = sizeWeight({ ...base, alignment: 'UNSET', newsActive: null, drawdownActive: null, drawdown: 'here' })
    expect(w).toEqual({ alignment: 'UNSET', ctx_bp: 10_000, news: { state: 'unknown', bp: 10_000 }, drawdown: { state: 'unknown', bp: 10_000 }, applied_bp: 10_000 })
  })
})
