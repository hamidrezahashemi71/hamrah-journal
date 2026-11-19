import { isClosable } from './card-kinds/link.ts'
import type { CardKindId } from './card-kinds/types.ts'
import type { PlanClosure } from './schemas/plan-closure.ts'

/**
 * **When a plan may be withdrawn by hand, and when a closure may be undone** (day 23B-5, HAMRAH_DAY_SYNC_SPEC §6,
 * D-359). Pure (rule 8): the repository reads the facts and asks; the route turns a sentence into a 400.
 */

/** What a withdrawal is judged on: the card, whether a closure holds it, whether a live trade is recorded from it. */
export interface WithdrawalFacts {
  readonly kind: CardKindId
  readonly mt5_ticket: string | null
  readonly deleted_at: string | null
  readonly closed: boolean
  readonly recorded: boolean
}

/**
 * **"I withdrew this plan" is for a plan that never became an order** (spec §6). A plan holding a broker ticket is closed
 * by the broker's own order state — by the sync, with evidence — never by a press that would say less than MetaTrader
 * knows. A plan already closed, or one a trade is recorded from, is not open: there is nothing to withdraw.
 *
 * **The same judgement for every closure without evidence** (UX-11A1, D-1029): «منقضی شد» by his press and the journal's
 * own close (item 14) are refused on exactly the plans «کنار گذاشتم» is.
 */
export function withdrawalRefusal(facts: WithdrawalFacts): string | null {
  if (!isClosable(facts.kind)) return 'only a plan can be withdrawn'
  if (facts.deleted_at !== null) return 'this plan is deleted'
  if (facts.mt5_ticket !== null) return `this plan holds ${facts.mt5_ticket} — MetaTrader's own order state closes it, through the sync`
  if (facts.closed) return 'this plan is already closed'
  if (facts.recorded) return 'a trade is already recorded from this plan'
  return null
}

/**
 * **Only a closure without evidence can be undone** — "Reopen": his withdrawal, an expiry, a plan that closed by itself
 * (UX-11A1). A broker closure is evidence: the order did end, and a press cannot make it not have (the same reason
 * `value_source` refuses to forget a fill, D-272).
 */
export function reopenRefusal(closure: PlanClosure | null): string | null {
  if (closure === null) return 'this plan is not closed'
  if (closure.source === 'BROKER') return `the broker closed this plan (${closure.order_ticket} ${closure.order_state}); that is not undone by hand`
  return null
}
