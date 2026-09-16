import { describe, expect, it } from 'vitest'

import { openRiskOf, openRiskPctBp, type OpenPlanFacts } from './openRisk.ts'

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
    expect(openRiskOf([A, B], [GOLD])).toEqual({ riskMinor: 15_000, counted: 2 })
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
    expect(openRiskOf([A, plan('c', overrides)], [GOLD])).toEqual({ riskMinor: 10_000, counted: 1 })
  })

  it('leaves out the plan being edited', () => {
    expect(openRiskOf([A, B], [GOLD], 'a')).toEqual({ riskMinor: 5_000, counted: 1 })
  })

  it('is nothing for no plans', () => {
    expect(openRiskOf([], [GOLD])).toEqual({ riskMinor: 0, counted: 0 })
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
