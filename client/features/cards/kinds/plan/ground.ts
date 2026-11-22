import type { PlanOutcome } from '../../../../../shared/plan-outcome.ts'
import type { CardGround } from '../../../../design/index.ts'

/**
 * **A plan's ground** (UX-11 items 16 and 17, his answers of 2026-11-22; D-1065) — decided here, by the kind, never by
 * the shell. In this order:
 *
 * 1. **a plan that no longer acts** (UX-8 A6: set aside, missed, expired, closed by itself, voided) — plain; its chip says why;
 * 2. **a trade recorded from it on the day** — closed whole and not veiled: its net's sign, profit or loss; a breakeven,
 *    still open, part-closed, or veiled while the day's balance is hidden — plain (the colour would give the sign away);
 * 3. **no trade yet, and its order is in MetaTrader** (`order`, the list's reading: the journal's live order, his
 *    «دستی گذاشتم» hold, or the sync's ticket — only while the plan is open) — breathing;
 * 4. otherwise — an open plan not yet sent, or one whose trade is filed on another day — plain.
 *
 * A live order has no outcome yet, so breathing and an outcome never meet; a trade ends the breathing even while a
 * hold outlives the fill.
 */
export interface PlanGroundFacts {
  readonly inactive: boolean
  /** An order of this plan known to be in MetaTrader while the plan is open — the list's reading. */
  readonly order: 'live' | 'none'
  readonly outcome: PlanOutcome
  readonly veiled: boolean
}

export function planGroundOf(facts: PlanGroundFacts): CardGround {
  if (facts.inactive) return 'plain'
  const { outcome } = facts
  if (outcome.state === 'closed') {
    if (facts.veiled || outcome.net_minor === 0) return 'plain'
    return outcome.net_minor > 0 ? 'profit' : 'loss'
  }
  if (outcome.state === 'open') return 'plain'
  return facts.order === 'live' ? 'breathing' : 'plain'
}
