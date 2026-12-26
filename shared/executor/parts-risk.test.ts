import { describe, expect, it } from 'vitest'

import { evaluate } from '../live-guard/evaluate.ts'
import { deal, facts, NOON } from '../live-guard/test-facts.ts'
import { riskOfHalves } from './parts-gate.ts'
import { planRiskMinor, type RiskGateFacts } from './risk-gate.ts'

/**
 * **The two halves' risk sums to the plan's, to the cent** (PLAN-PARTS-2, D-1237) — over every split of odd totals, with a price
 * value and a commission that do not divide: what the two ledger rows will hold is what the day's room is counted from.
 */
const guard = facts()
const GOLD = guard.instruments.get('XAUUSD')
if (GOLD === undefined) throw new Error('no gold in the fixture')
/** 33.33 a point a lot, and 0.67 for 0.03 lot: both round at almost every size. */
const awkward = { ...guard, instruments: new Map([...guard.instruments, ['XAUUSD', { ...GOLD, value_per_unit_minor: 3_333 }]]) }
const OPENING = deal({ entry: 'IN', commission_minor: -67, volume_lots_hundredths: 3, broker_time_unix: NOON - 2 * 86_400 })
type Facts = Parameters<typeof riskOfHalves>[0]

const of = (total: number, part1: number | null, stop = 414_873): Facts => ({
  plan: {
    symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: stop, target_price_scaled: 415_200, volume_lots_hundredths: total,
    target2_price_scaled: part1 === null ? null : 415_400, part1_lots_hundredths: part1,
  },
  judged: { facts: awkward, evaluation: evaluate(awkward, []), deals: [OPENING] },
})
const whole = (given: RiskGateFacts): number => {
  const risk = planRiskMinor(given)
  if (typeof risk !== 'number') throw new Error('the fixture is priced')
  return risk
}

describe('a pair’s risk, half by half', () => {
  it('sums to the plan’s exactly for every split of every total to 0.31 — and rounding each half alone would not', () => {
    let drifted = 0
    for (let total = 2; total <= 31; total += 1) {
      for (let part1 = 1; part1 < total; part1 += 1) {
        const given = of(total, part1)
        const halves = riskOfHalves(given, whole(given))
        if (halves === null) throw new Error('no halves')
        expect(halves[0] + halves[1], `${String(part1)} of ${String(total)}`).toBe(whole(given))
        expect(halves[0], 'the first half is its own order’s risk').toBe(whole(of(part1, null)))
        expect(halves[1]).toBeGreaterThan(0)
        if (halves[1] !== whole(of(total - part1, null))) drifted += 1
      }
    }
    expect(drifted, 'the fixture must hold splits whose halves, rounded alone, do not sum').toBeGreaterThan(0)
  })
  it('is null for a one-target plan, and for a risk nobody knows', () => {
    expect(riskOfHalves(of(10, null), 5_000)).toBeNull()
    expect(riskOfHalves(of(10, 5), null)).toBeNull()
    expect(riskOfHalves({ ...of(10, 5), judged: null }, 5_000)).toBeNull()
  })
})
