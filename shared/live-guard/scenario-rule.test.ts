import { describe, expect, it } from 'vitest'

import { dayBudget } from './budget.ts'
import { dayFigures } from './day-figures.ts'
import { evaluate } from './evaluate.ts'
import type { ScenarioPositions } from './facts.ts'
import { deal, facts, firedFrom, position } from './test-facts.ts'

/**
 * **R20 — two alternatives of one scenario are open at once** (PLAN-1). The account is `test-facts.ts`'s: 10,000.00 at
 * the day's start, gold at 100.00 per 1.00 per lot.
 *
 * The group math the brief asks of the budget, in the three states it names — worked by hand, and held here beside the
 * rule because the two are one claim: **the budget needs nothing from the group.**
 *
 * | filled | positions open | risk used (`dayBudget`) | R20 |
 * |---|---|---|---|
 * | none | none | 0.00 | — |
 * | one — the buy: 0.05 lot, stop 10.00 away | one | 50.00 | — |
 * | both — and the sell: 0.10 lot, stop 6.00 away | two | 50.00 + 60.00 = 110.00, the full sum | fires, level 2 |
 *
 * (While none is filled the group counts once, at its largest, in "risk in open plans" — `openRisk.test.ts`. The guard's
 * budget holds no plan at all: D-388.)
 *
 * Red-proofs, each a mutation of `r20-alternatives-both-open.ts` run against this file alone, each red: fired with one
 * alternative open; two positions of ONE plan counted as two alternatives; a position of no plan counted; the level
 * made 3; fired again for the same positions; the rule left out of `GUARD_RULES`.
 */
const BUY = position({ ticket: 'POSITION:386000101', direction: 'LONG', volume_lots_hundredths: 5, entry_scaled: 415_000, stop_scaled: 414_000 })
const SELL = position({ ticket: 'POSITION:386000102', direction: 'SHORT', volume_lots_hundredths: 10, entry_scaled: 416_000, stop_scaled: 416_600 })
const GROUP: ScenarioPositions = { group_id: '5c3e0000-0000-4000-8000-000000000001', plans: [[386_000_101], [386_000_102]] }
/** A budget of 2%, so the risk used is a figure: 200.00 of the 10,000.00. */
const BUDGET = { budget_bp: 200 }
/** The deals that opened the two today, at no commission — so what closing each will cost is known, and is nothing. */
const OPENED_BUY = deal({ entry: 'IN', position_id: 386_000_101, volume_lots_hundredths: 5 })
const OPENED_SELL = deal({ entry: 'IN', position_id: 386_000_102, volume_lots_hundredths: 10, deal_type: 'SELL' })

const r20 = (given: Parameters<typeof facts>[0], fired = firedFrom([])) => evaluate(facts(given), fired).alerts.filter((alert) => alert.rule === 'R20')
const usedMinor = (given: Parameters<typeof facts>[0]): number | string => {
  const built = facts({ settings: BUDGET, ...given })
  const used = dayBudget(built, dayFigures(built))?.used
  return used?.state === 'known' ? used.open_risk_minor : `unknown: ${String(used?.state)}`
}

describe('R20 — two alternatives open at once', () => {
  it('says nothing while neither is filled, and the guard counts no risk for plans', () => {
    expect(r20({ scenarios: [GROUP] })).toEqual([])
    expect(usedMinor({ scenarios: [GROUP] })).toBe(0)
  })

  it('says nothing while one is filled, and the budget holds that one position', () => {
    expect(r20({ scenarios: [GROUP], positions: [BUY] })).toEqual([])
    expect(usedMinor({ scenarios: [GROUP], positions: [BUY], deals: [OPENED_BUY] })).toBe(5_000)
  })

  it('fires once at level 2 when both are filled — and the budget already holds the full sum of the two', () => {
    expect(r20({ scenarios: [GROUP], positions: [BUY, SELL] })).toEqual([{
      rule: 'R20', level: 2, subject: '386000101+386000102', step: 0, measured: { symbol: 'XAUUSD', alternatives: 2 },
    }])
    expect(usedMinor({ scenarios: [GROUP], positions: [BUY, SELL], deals: [OPENED_BUY, OPENED_SELL] })).toBe(11_000)
    // The group changes nothing in the budget: the same two positions with no group at all are the same 110.00.
    expect(usedMinor({ positions: [BUY, SELL], deals: [OPENED_BUY, OPENED_SELL] })).toBe(11_000)
  })

  it('does not fire again for the same two positions on the same broker day', () => {
    const first = r20({ scenarios: [GROUP], positions: [BUY, SELL] })
    expect(r20({ scenarios: [GROUP], positions: [BUY, SELL] }, firedFrom(first))).toEqual([])
  })

  it('says it again when a third alternative fills: that is a new set of positions', () => {
    const third = position({ ticket: 'POSITION:386000103', symbol: 'US30' })
    const three: ScenarioPositions = { ...GROUP, plans: [...GROUP.plans, [386_000_103]] }
    const first = r20({ scenarios: [three], positions: [BUY, SELL] })
    expect(r20({ scenarios: [three], positions: [BUY, SELL, third] }, firedFrom(first))).toEqual([{
      rule: 'R20', level: 2, subject: '386000101+386000102+386000103', step: 0, measured: { symbol: 'US30, XAUUSD', alternatives: 3 },
    }])
  })

  it('counts one plan with two open positions as one alternative: a plan pyramided into is not its own either/or', () => {
    const onePlan: ScenarioPositions = { ...GROUP, plans: [[386_000_101, 386_000_102], [386_000_199]] }
    expect(r20({ scenarios: [onePlan], positions: [BUY, SELL] })).toEqual([])
  })

  it('says nothing of two open positions that are not alternatives, or are alternatives of two different groups', () => {
    expect(r20({ positions: [BUY, SELL] })).toEqual([])
    const apart: ScenarioPositions[] = [
      { group_id: 'a', plans: [[386_000_101], [386_000_901]] },
      { group_id: 'b', plans: [[386_000_102], [386_000_902]] },
    ]
    expect(r20({ scenarios: apart, positions: [BUY, SELL] })).toEqual([])
  })

  it('names each group that has two open, separately', () => {
    const other = [position({ ticket: 'POSITION:386000201' }), position({ ticket: 'POSITION:386000202' })]
    const two: ScenarioPositions[] = [GROUP, { group_id: 'b', plans: [[386_000_201], [386_000_202]] }]
    expect(r20({ scenarios: two, positions: [BUY, SELL, ...other] }).map((alert) => alert.subject)).toEqual(['386000101+386000102', '386000201+386000202'])
  })

  it('leaves every other rule exactly as it was: the same day judged with and without the group differs by R20 alone', () => {
    const given = { positions: [BUY, SELL], settings: BUDGET }
    const without = evaluate(facts(given), []).alerts
    const withGroup = evaluate(facts({ ...given, scenarios: [GROUP] }), []).alerts
    expect(withGroup.filter((alert) => alert.rule !== 'R20')).toEqual(without)
    expect(without.filter((alert) => alert.rule === 'R20')).toEqual([])
  })
})
