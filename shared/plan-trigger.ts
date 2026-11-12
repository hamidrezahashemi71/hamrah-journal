import { isClosable } from './card-kinds/link.ts'
import type { CardKindId } from './card-kinds/types.ts'

/**
 * **«تریگر زد» — when a prep-born #plan may be stamped, and when the stamp may be taken back** (UX-8 A2, the owner's
 * ruling of 2026-11-12: one press stamps the minute; a 15-second undo; D-978). Pure (rule 8): the repository reads the
 * facts and asks; the route turns a sentence into a 400.
 *
 * A plan made from a prep level is written before its trigger exists: its figures are approximate words in its text
 * (A1) and «ارسال» must stay locked until he says the trigger fired. **Prep-born is a fact written once at the plan's
 * create** (`cards.trigger_required`, 0068) — never read off the link it was drawn from, which a patch, a detach, a
 * purge or the auto-link can move (data-integrity-reviewer, M1/M2). **Awaiting** is derived: required, not stamped.
 */
export interface TriggerFacts {
  readonly kind: CardKindId
  readonly deleted_at: string | null
  readonly trigger_required: 1 | null
  readonly triggered_at: string | null
  readonly open: boolean
}

export function triggerRefusal(facts: TriggerFacts): string | null {
  if (!isClosable(facts.kind)) return 'only a plan is triggered'
  if (facts.deleted_at !== null) return 'this plan is deleted'
  if (facts.trigger_required !== 1) return 'only a plan made from a prep level waits for its trigger'
  if (facts.triggered_at !== null) return 'this plan’s trigger is stamped already'
  if (!facts.open) return 'this plan is no longer open'
  return null
}

/** Taken back — his undo — only while no order was sent for the plan: once one was, the trigger is what it was sent on. */
export function untriggerRefusal(facts: Pick<TriggerFacts, 'kind' | 'deleted_at' | 'triggered_at'> & { readonly had_order: boolean }): string | null {
  if (!isClosable(facts.kind)) return 'only a plan is triggered'
  if (facts.deleted_at !== null) return 'this plan is deleted'
  if (facts.triggered_at === null) return 'this plan’s trigger is not stamped'
  if (facts.had_order) return 'an order was sent for this plan — its trigger stays'
  return null
}

/** **Waits for its trigger**: made from a prep level, and not stamped. The lock on «ارسال» (S1's `awaiting-trigger`). */
export const awaitsTrigger = (plan: { readonly trigger_required: 1 | null; readonly triggered_at: string | null }): boolean =>
  plan.trigger_required === 1 && plan.triggered_at === null
