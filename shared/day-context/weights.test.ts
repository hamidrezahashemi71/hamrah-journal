import { describe, expect, it } from 'vitest'

import { gradeByRule } from '../plan-build/grade.ts'
import { DEFAULT_GUARD_SETTINGS } from '../schemas/guard-settings.ts'
import { composeWeightBp, drawdownWeightBp, gradeWeightBp, newsNear, sizeWeight, weightedRiskBp } from './weights.ts'

/**
 * His weights (CTX-1 item 3), hand-written: with 1.00 · range 0.75 · against 0.50 · near the news 0.50 · in drawdown
 * 0.50 — read since PLAN-3 through the grade, the four rows of his ruling of 2026-10-30 (D-837).
 */
const MINE = { ...DEFAULT_GUARD_SETTINGS, ctx_with_bp: 9_000, ctx_range_bp: 7_000, ctx_against_bp: 4_000, news_weight_bp: 6_000 }

describe('gradeWeightBp — the four rows', () => {
  it.each([
    { alignment: 'WITH', news: 'none', grade: 'A', bp: 9_000 },
    { alignment: 'RANGE', news: 'none', grade: 'B', bp: 7_000 },
    { alignment: 'AGAINST', news: 'none', grade: 'C', bp: 4_000 }, // C-خلاف
    { alignment: 'WITH', news: 'event', grade: 'C', bp: 6_000 }, // the rule's C for the news: C-خبر
    { alignment: 'RANGE', news: 'event', grade: 'C', bp: 6_000 },
    { alignment: 'UNSET', news: 'event', grade: 'C', bp: 6_000 },
    { alignment: 'AGAINST', news: 'event', grade: 'C', bp: 4_000 }, // both: the smaller of the two
    { alignment: 'UNSET', news: 'none', grade: null, bp: 10_000 }, // no context: 1.00, said
    { alignment: 'UNSET', news: 'unknown', grade: null, bp: 10_000 },
  ] as const)('the rule on $alignment, news $news: $grade weighs $bp', ({ alignment, news, grade, bp }) => {
    const rule = gradeByRule(alignment, news)
    expect(rule.rule).toBe(grade)
    expect(gradeWeightBp(rule.rule, rule, MINE)).toBe(bp)
  })

  it('weighs a grade he chose by its own row — and a C he chose as «خلاف», never as the news', () => {
    const news = gradeByRule('WITH', 'event') // the rule says C for the news
    expect(gradeWeightBp('A', news, MINE)).toBe(9_000)
    expect(gradeWeightBp('B', news, MINE)).toBe(7_000)
    const range = gradeByRule('RANGE', 'none')
    expect(gradeWeightBp('C', range, MINE)).toBe(4_000)
    expect(gradeWeightBp('C', gradeByRule('UNSET', 'none'), MINE)).toBe(4_000)
  })

  it('takes the smaller row when the context is against AND a release is near, whichever it is', () => {
    const both = gradeByRule('AGAINST', 'event')
    expect(both).toEqual({ rule: 'C', reason: 'AGAINST_NEWS' })
    expect(gradeWeightBp('C', both, { ...MINE, ctx_against_bp: 7_000, news_weight_bp: 3_000 })).toBe(3_000)
    expect(gradeWeightBp('C', both, { ...MINE, ctx_against_bp: 2_000, news_weight_bp: 3_000 })).toBe(2_000)
  })

  /**
   * **His own weights, his ruling of 2026-10-31**: when more than one C applies, the grade weighs the MINIMUM of the
   * applicable C rows. His C-خلاف is 0 and must stay 0 — against the context near a release is 0, never the news row's
   * 0.50. Red-proof, against this file alone: `AGAINST_NEWS` weighed by the news row alone turned this case red,
   * and the two older AGAINST_NEWS cases above.
   */
  it('weighs against + news at his C-خلاف 0 — the minimum of the two C rows, never C-خبر 0.50', () => {
    const his = { ...DEFAULT_GUARD_SETTINGS, ctx_against_bp: 0, news_weight_bp: 5_000 }
    expect(gradeWeightBp('C', gradeByRule('AGAINST', 'event'), his)).toBe(0)
    const w = sizeWeight({ alignment: 'AGAINST', symbol: 'XAUUSD', settings: his, newsActive: ['USD'], drawdownActive: false, drawdown: 'in-limit' })
    expect([w.grade, w.rule.reason, w.applied_bp]).toEqual(['C', 'AGAINST_NEWS', 0])
    // News alone still weighs C-خبر: the minimum is over the rows that APPLY.
    expect(gradeWeightBp('C', gradeByRule('WITH', 'event'), his)).toBe(5_000)
  })
})

describe('newsNear', () => {
  it('names the symbol’s own currencies with a release in the window', () => {
    expect(newsNear('XAUUSD', ['USD'])).toEqual({ state: 'event', currencies: ['USD'] })
    expect(newsNear('EURUSD', ['EUR', 'GBP'])).toEqual({ state: 'event', currencies: ['EUR'] })
  })
  it('is none when the releases are on currencies the symbol does not have', () => {
    expect(newsNear('XAUUSD', ['EUR'])).toEqual({ state: 'none' })
  })
  it('is unknown when the calendar is (owner’s ruling)', () => {
    expect(newsNear('XAUUSD', null)).toEqual({ state: 'unknown' })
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
    { factors: [10_000, 10_000], w: 10_000 },
    { factors: [7_500, 5_000], w: 3_750 }, // B in a drawdown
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
  it('is A and 1.00 with the context, no news, no drawdown', () => {
    const w = sizeWeight({ ...base, alignment: 'WITH', drawdown: 'here' })
    expect([w.grade, w.applied_bp]).toEqual(['A', 10_000])
  })
  it('is C and 0.50 against the context near USD news — the news counted once, through the grade (D-837)', () => {
    const w = sizeWeight({ ...base, alignment: 'AGAINST', newsActive: ['USD'], drawdown: 'here' })
    expect(w.rule).toEqual({ rule: 'C', reason: 'AGAINST_NEWS' })
    expect(w.applied_bp).toBe(5_000)
  })
  it('applies the drawdown in the calculator: B × drawdown = 0.375', () => {
    const w = sizeWeight({ ...base, alignment: 'RANGE', drawdownActive: true, drawdown: 'here' })
    expect(w.drawdown).toEqual({ state: 'on', bp: 5_000 })
    expect(w.applied_bp).toBe(3_750)
  })
  it('shows the drawdown in the panel and leaves it out of the product', () => {
    const w = sizeWeight({ ...base, alignment: 'RANGE', drawdownActive: true, drawdown: 'in-limit' })
    expect(w.drawdown).toEqual({ state: 'inside', bp: 5_000 })
    expect(w.applied_bp).toBe(7_500)
  })
  it('weighs a cleared grade as the rule’s, never 1.00 (data-integrity-reviewer)', () => {
    const w = sizeWeight({ ...base, alignment: 'AGAINST', newsActive: ['USD'], drawdown: 'in-limit', grade: null })
    expect([w.grade, w.applied_bp]).toEqual(['C', 5_000])
  })
    it('weighs his grade when he chose one — the plan form’s path', () => {
    const w = sizeWeight({ ...base, alignment: 'RANGE', drawdown: 'in-limit', grade: 'A' })
    expect([w.rule.rule, w.grade, w.applied_bp]).toEqual(['B', 'A', 10_000])
  })
  it('says unknown, and weighs 1.00, when the guard has not read the news or the drawdown', () => {
    const w = sizeWeight({ ...base, alignment: 'UNSET', newsActive: null, drawdownActive: null, drawdown: 'here' })
    expect(w).toEqual({
      alignment: 'UNSET', news: { state: 'unknown' }, rule: { rule: null, reason: 'UNSET' }, grade: null, grade_bp: 10_000,
      drawdown: { state: 'unknown', bp: 10_000 }, applied_bp: 10_000,
    })
  })
})
