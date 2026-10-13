import { describe, expect, it } from 'vitest'

import { openRiskOf, openRiskPctBp, openRiskWith, type OpenPlanFacts, type ScenarioFacts } from './openRisk.ts'

/**
 * Risk in open plans (14, D-204). **Worked by hand**, gold at its seeded spec: price scale 100, $100.00 per 1.00 per
 * lot, so a plan risks `distance × volume × 10000 / 10000` minor units.
 *
 * - A: 4400.00 → 4399.00 (100), 1.00 lot (100)  → 10,000 minor = $100.00 — 1.00% of the $10,000 it was written at
 * - B: 4400.00 → 4398.00 (200), 0.25 lot (25)   →  5,000 minor =  $50.00 — 1.00% of the $5,000 it was written at
 *
 * Together $150.00: **1.50%** of a $10,000 account. The cards' own percentages add to 2.00%, which is a percentage
 * of nothing — that is the case this module exists for.
 */
const GOLD = { symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

function plan(id: string, overrides: Partial<OpenPlanFacts>): OpenPlanFacts {
  return {
    id,
    symbol: 'XAUUSD',
    entry_price_scaled: 440_000,
    stop_price_scaled: 439_900,
    volume_lots_hundredths: 100,
    ...overrides,
  }
}

const A = plan('a', {})
const B = plan('b', { stop_price_scaled: 439_800, volume_lots_hundredths: 25 })

describe('openRiskOf', () => {
  it('adds the money each plan risks', () => {
    expect(openRiskOf([A, B], [GOLD])).toEqual({ riskMinor: 15_000, counted: 2, groupedOnce: 0 })
  })

  it('divides the total once, by the balance now — not the sum of each card\'s own percentage', () => {
    const { riskMinor } = openRiskOf([A, B], [GOLD])
    expect(openRiskPctBp(riskMinor, 1_000_000)).toBe(150)
  })

  it.each([
    ['no stop', { stop_price_scaled: null }],
    ['no entry', { entry_price_scaled: null }],
    ['no size', { volume_lots_hundredths: null }],
    ['an instrument not in the table', { symbol: 'EURUSD' }],
    ['no symbol at all', { symbol: null }],
  ])('counts nothing for a plan with %s', (_label, overrides) => {
    expect(openRiskOf([A, plan('c', overrides)], [GOLD])).toEqual({ riskMinor: 10_000, counted: 1, groupedOnce: 0 })
  })

  it('leaves out the plan being edited', () => {
    expect(openRiskOf([A, B], [GOLD], 'a')).toEqual({ riskMinor: 5_000, counted: 1, groupedOnce: 0 })
  })

  it('is nothing for no plans', () => {
    expect(openRiskOf([], [GOLD])).toEqual({ riskMinor: 0, counted: 0, groupedOnce: 0 })
  })
})

/**
 * **Either/or alternatives** (PLAN-1, owner's ruling 2026-10-13). Worked by hand from A ($100.00) and B ($50.00) above,
 * and C: 4400.00 → 4397.00 (300), 0.10 lot (10) → 3,000 minor = $30.00.
 *
 * | what has become of the group | what the open plans risk |
 * |---|---|
 * | A or B, neither filled | the larger: $100.00 |
 * | A or B, and C standing alone | $100.00 + $30.00 = $130.00 |
 * | A filled (a trade now, off this list), B still open | B in full: $50.00 |
 * | A and B both filled | nothing here — both are trades, and the guard's budget sums the two positions |
 *
 * Red-proofs, each a mutation of `openRisk.ts` run against this file alone, each red: the group summed instead of its
 * largest taken; the smallest taken; the largest still taken after one was filled; two groups judged as one; a group
 * the list does not hold counted once; the plan on screen left out of its own group.
 */
describe('openRiskOf — either/or alternatives', () => {
  const G = '5c3e0000-0000-4000-8000-000000000001'
  const H = '5c3e0000-0000-4000-8000-000000000002'
  const C = plan('c', { stop_price_scaled: 439_700, volume_lots_hundredths: 10 })
  const inGroup = (one: OpenPlanFacts, group: string): OpenPlanFacts => ({ ...one, scenario_group_id: group })
  const member = (group: string, state: ScenarioFacts['state']): ScenarioFacts => ({ group_id: group, state })

  it('counts a group once, at its largest member, while none of it is filled', () => {
    const open = [member(G, 'open'), member(G, 'open')]
    expect(openRiskOf([inGroup(A, G), inGroup(B, G)], [GOLD], undefined, open)).toEqual({ riskMinor: 10_000, counted: 2, groupedOnce: 1 })
    // The order he wrote them in does not choose the figure.
    expect(openRiskOf([inGroup(B, G), inGroup(A, G)], [GOLD], undefined, open).riskMinor).toBe(10_000)
  })

  it('adds a plan that stands alone to the group’s largest', () => {
    expect(openRiskOf([inGroup(A, G), inGroup(B, G), C], [GOLD], undefined, [member(G, 'open'), member(G, 'open')])).toEqual({ riskMinor: 13_000, counted: 3, groupedOnce: 1 })
  })

  it('counts what is still open in full once one alternative is filled', () => {
    // A was filled: it is a trade now and not on the open list. B's order may still be working.
    expect(openRiskOf([inGroup(B, G)], [GOLD], undefined, [member(G, 'filled'), member(G, 'open')])).toEqual({ riskMinor: 5_000, counted: 1, groupedOnce: 0 })
    // Three alternatives, one filled: the two still open are both counted, summed.
    expect(openRiskOf([inGroup(B, G), inGroup(C, G)], [GOLD], undefined, [member(G, 'filled'), member(G, 'open'), member(G, 'open')]).riskMinor).toBe(8_000)
  })

  it('counts nothing here when both are filled: they are trades, and no longer open plans', () => {
    expect(openRiskOf([], [GOLD], undefined, [member(G, 'filled'), member(G, 'filled')])).toEqual({ riskMinor: 0, counted: 0, groupedOnce: 0 })
  })

  it('still takes the largest when one alternative was withdrawn or its order ended: closed is not filled', () => {
    expect(openRiskOf([inGroup(A, G), inGroup(C, G)], [GOLD], undefined, [member(G, 'open'), member(G, 'open'), member(G, 'closed')]).riskMinor).toBe(10_000)
  })

  it('keeps two groups apart: each is counted at its own largest', () => {
    const D = plan('d', { volume_lots_hundredths: 50 }) // $50.00
    const groups = [member(G, 'open'), member(G, 'open'), member(H, 'open'), member(H, 'open')]
    expect(openRiskOf([inGroup(A, G), inGroup(B, G), inGroup(C, H), inGroup(D, H)], [GOLD], undefined, groups)).toEqual({ riskMinor: 15_000, counted: 4, groupedOnce: 2 })
  })

  it('takes the largest of those that can be priced, and a group of one is simply that plan', () => {
    const unpriced = inGroup(plan('u', { stop_price_scaled: null }), G)
    expect(openRiskOf([inGroup(B, G), unpriced], [GOLD], undefined, [member(G, 'open'), member(G, 'open')])).toEqual({ riskMinor: 5_000, counted: 1, groupedOnce: 0 })
  })

  it('counts every plan in full when it is told of no groups: a plan’s own column alone never hides its risk', () => {
    expect(openRiskOf([inGroup(A, G), inGroup(B, G)], [GOLD]).riskMinor).toBe(15_000)
    expect(openRiskOf([inGroup(A, G), inGroup(B, G)], [GOLD], undefined, [member(H, 'open')]).riskMinor).toBe(15_000)
    expect(openRiskOf([A, B], [GOLD], undefined, [member(G, 'open')]).riskMinor).toBe(15_000)
  })
})

describe('openRiskWith — the plan on screen', () => {
  const G = '5c3e0000-0000-4000-8000-000000000001'
  const grouped = [{ ...A, scenario_group_id: G }, { ...B, scenario_group_id: G }]
  const open: ScenarioFacts[] = [{ group_id: G, state: 'open' }, { group_id: G, state: 'open' }]

  it('adds a new plan to what is already open, and says how many others that is', () => {
    expect(openRiskWith([A, B], [GOLD], { id: undefined, riskMinor: 2_000 })).toMatchObject({ riskMinor: 17_000, others: 2 })
  })

  it('counts the plan being edited by the figure on screen, not the one saved', () => {
    expect(openRiskWith([A, B], [GOLD], { id: 'a', riskMinor: 20_000 })).toMatchObject({ riskMinor: 25_000, others: 1 })
  })

  it('keeps the plan being edited in its group: the larger of what is on screen and its alternative', () => {
    // B on screen at $50.00 beside A at $100.00: still $100.00, not $150.00.
    expect(openRiskWith(grouped, [GOLD], { id: 'b', riskMinor: 5_000 }, open)).toMatchObject({ riskMinor: 10_000, others: 1 })
    // Raised on screen past its alternative, it is the one that counts.
    expect(openRiskWith(grouped, [GOLD], { id: 'b', riskMinor: 30_000 }, open)).toMatchObject({ riskMinor: 30_000, others: 1 })
  })
})

describe('openRiskPctBp', () => {
  it.each([
    ['an unknown balance', null],
    ['an empty account', 0],
    ['an account below zero', -5_000],
  ])('has no percentage of %s', (_label, balance) => {
    expect(openRiskPctBp(15_000, balance)).toBeNull()
  })

  it('rounds to the basis point: $150.00 of $9,999.00 is 1.5002% → 150', () => {
    expect(openRiskPctBp(15_000, 999_900)).toBe(150)
  })
})
