import type { DuplicateOffer } from '../../../shared/schemas/plan-duplicate.ts'

/**
 * **Whether «تکثیر» is offered** (PLAN-DUP-1, D-1116) — pure, from the plan's own state and the executor's reader's answer on
 * its orders (S7's key, `own-orders-door.ts`). Allow-lists, so a key this list does not know is refused:
 *
 * - **an open plan** — a second part beside it, its order live or not: refused while what became of its order is in doubt
 *   (`plan-unknown`; `settle-read`, the same doubt one read later; `no-facts` — it ended and no deals read since rules out a
 *   part fill), and once it has filled;
 * - **a plan that ended without a trade** — only when none of its orders is or may be live: `no-live` (it never had one) or
 *   `resend` (its last one ended, and a deals read since shows no fill);
 * - **any other** — filled, recorded as a trade, or marked «از دست رفت» — is neither, and is not offered;
 * - **and none while an alternative of its either/or has an order that has not ended, or has filled** (D-1275) — asked beside the key: S7
 *   names the group only once the plan's own orders pass, so `plan-live` would hide it, and the duplicate stands outside the
 *   group, where S7 would let it be sent beside the alternative's.
 *
 * S7's other later refusals (D-1273, D-1274) are said only over orders of its own that are none or over, so they change no offer.
 */
export type PlanState = 'open' | 'ended' | 'other'

const OWN_ARE_OVER: readonly string[] = ['no-live', 'resend', 'sibling-unread', 'sibling-by-hand', 'ticketed', 'by-hand']
const OPEN_MAY: readonly string[] = [...OWN_ARE_OVER, 'plan-live', 'plan-cancelling', 'plan-waiting']
const ENDED_MAY = OWN_ARE_OVER

/** Ended: a closure, whoever wrote it. Other: marked missed, or a live trade recorded from it. A plan of words alone is open. */
export function planStateOf(facts: { readonly closed: boolean; readonly missed: boolean; readonly recorded: boolean }): PlanState {
  if (facts.missed || facts.recorded) return 'other'
  return facts.closed ? 'ended' : 'open'
}

/** `key` null: the executor's reader could not be asked — refused, never read as "none". */
export function duplicateOffer(state: PlanState, key: string | null, siblingStands: boolean): DuplicateOffer {
  if (state === 'other' || key === 'plan-filled') return { offered: false, why: 'state' }
  if (siblingStands) return { offered: false, why: 'orders' }
  const may = state === 'open' ? OPEN_MAY : ENDED_MAY
  return key !== null && may.includes(key) ? { offered: true } : { offered: false, why: 'orders' }
}
