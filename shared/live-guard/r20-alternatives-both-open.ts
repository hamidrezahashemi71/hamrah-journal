import { groupSubject, hasFired, numberOfTicket } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R20 — two alternatives of one scenario are open at once** (PLAN-1, owner's instruction 2026-10-13; level 2).
 *
 * He wrote two plans as either/or — "sell high" or "buy the pullback" — meaning to take one. When a position is open
 * from each, he holds both: on one symbol that is a hedge, on two it is twice the risk he planned for. The guard says
 * so once; it never closes anything and never touches an order (spec §1.1).
 *
 * ## What it reads, and what it does not
 *
 * **The budget needs nothing from this rule.** Two positions are two positions: the day's budget already sums both in full,
 * and R9 already fires when that is over the budget. This rule says the one thing the figures cannot — that the two
 * were meant to be alternatives.
 *
 * It reads `facts.scenarios`: for each group, the position numbers each of its plans leads to — and **nothing else of
 * a card**. No price, no size, no risk a card holds enters the guard (D-388, `two-risk-measures.test.ts`); R17's
 * `facts.trades` is the precedent for reading a card's identity and none of its figures.
 *
 * ## Which positions are a plan's
 *
 * Found by ticket only, by the tick (`listScenarioPositions`): the number of the order or position the plan itself
 * holds — a position's id is the ticket of the order that opened it — and the position of the trade recorded from it.
 * **Two alternatives he typed by hand, with no ticket on either and no trade recorded from either, cannot be seen**:
 * nothing links them to a position, and nothing is guessed from a symbol and a side.
 *
 * Fires once per broker day for the same set of positions (`hasFired`); a third alternative filling later is a new
 * set, and is said again.
 */
export const r20AlternativesBothOpen: GuardRule = {
  id: 'R20',
  judge({ facts, fired }) {
    return facts.scenarios.flatMap((group) => {
      // Per plan, its positions that are open now. One plan with two open positions is one alternative, not two.
      const open = group.plans
        .map((numbers) => facts.positions.filter((position) => numbers.includes(Number(numberOfTicket(position.ticket)))))
        .filter((positions) => positions.length > 0)
      if (open.length < 2) return []

      const positions = open.flat()
      const subject = groupSubject(positions.map((position) => position.ticket))
      if (hasFired(fired, 'R20', subject, 0)) return []
      return [{
        rule: 'R20' as const, level: 2 as const, subject, step: 0,
        measured: { symbol: [...new Set(positions.map((position) => position.symbol))].sort().join(', '), alternatives: open.length },
      }]
    })
  },
}
