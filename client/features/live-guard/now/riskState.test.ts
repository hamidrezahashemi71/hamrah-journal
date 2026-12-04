import { describe, expect, it } from 'vitest'

import type { BudgetStatus } from '../../../../shared/live-guard/status.ts'
import { L3_PCT } from '../../../../shared/live-guard/prop-drawdown.ts'
import { EDGE, leftShareOfBudget, NEAR, riskStateOf, shareState } from './riskState.ts'

/**
 * **The three states, at their edges** (GUARD-BOX-1 §1.6, §4.1; D-1140): near from ½, the edge from ⅘, by integer
 * cross-multiplication; the rail's share rounded against him; a printed figure and its state never disagree (A5).
 */
const budget = (budget_minor: number | null, used: BudgetStatus['used']): BudgetStatus => ({ budget_minor, halved: false, used, lock: null })
const used = (used_minor: number): BudgetStatus['used'] => ({ state: 'known', open_risk_minor: 0, used_minor })

describe('where a measure stands against its limit', () => {
  it.each([
    [0, 100, 'calm'], [49, 100, 'calm'], [50, 100, 'near'], [79, 100, 'near'], [80, 100, 'edge'], [100, 100, 'edge'], [120, 100, 'edge'],
  ] as const)('%i of %i is %s', (usedPart, limit, state) => {
    expect(riskStateOf(usedPart, limit)).toBe(state)
  })

  it('takes odd limits whole, with no float: 1 of 3 calm, 2 of 3 near, 1 of 2 trades near, 2 of 2 the edge', () => {
    expect(riskStateOf(1, 3)).toBe('calm')
    expect(riskStateOf(2, 3)).toBe('near')
    expect(riskStateOf(1, 2)).toBe('near')
    expect(riskStateOf(2, 2)).toBe('edge')
    expect(riskStateOf(239, 300)).toBe('near')
    expect(riskStateOf(240, 300)).toBe('edge')
  })

  it('has no state for a limit that is not a positive amount', () => {
    expect(riskStateOf(0, 0)).toBeNull()
    expect(riskStateOf(5, -100)).toBeNull()
  })

  it('turns to the edge at the very moment R30 and R31 speak at level 3 — the two can never drift apart', () => {
    expect(EDGE.num * 100).toBe(L3_PCT * EDGE.den)
    expect(NEAR).toEqual({ num: 1, den: 2 })
  })
})

describe('the risk left as a share of today\'s budget', () => {
  it('rounds against him: 1 used of 300.00 leaves 99, not 100', () => {
    expect(leftShareOfBudget(budget(30_000, used(100)))).toBe(99)
    expect(leftShareOfBudget(budget(30_000, used(0)))).toBe(100)
    expect(leftShareOfBudget(budget(30_000, used(7_500)))).toBe(75)
  })

  it('keeps its sign over the budget: 360.00 used of 300.00 is −20', () => {
    expect(leftShareOfBudget(budget(30_000, used(36_000)))).toBe(-20)
  })

  it('is null with no budget set, a budget of zero or less, or a risk used that cannot be told', () => {
    expect(leftShareOfBudget(budget(null, used(0)))).toBeNull()
    expect(leftShareOfBudget(budget(0, used(0)))).toBeNull()
    expect(leftShareOfBudget(budget(-100, used(0)))).toBeNull()
    expect(leftShareOfBudget(budget(30_000, { state: 'unknown', reason: 'no-stop' }))).toBeNull()
  })

  it('takes its state from the printed figure: 49.5 % used prints 50 left — near, as he reads it', () => {
    const at = (usedMinor: number): [number | null, string | null] => {
      const share = leftShareOfBudget(budget(100_000, used(usedMinor)))
      return [share, share === null ? null : shareState(share)]
    }
    expect(at(49_499)).toEqual([50, 'near'])
    expect(at(49_500)).toEqual([50, 'near'])
    expect(at(50_000)).toEqual([50, 'near'])
    expect(at(49_000)).toEqual([51, 'calm'])
    expect(at(79_500)).toEqual([20, 'edge'])
    expect(at(80_000)).toEqual([20, 'edge'])
    expect(at(79_000)).toEqual([21, 'near'])
  })
})
