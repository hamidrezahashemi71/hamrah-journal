import type { Db } from '../db/connection.ts'
import { getCard } from '../repository/cards.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { holdByHand, releaseHandHold } from '../repository/plan-hand-holds.ts'

/**
 * **«دستی گذاشتم» — a plan he placed by hand in MetaTrader, held open; «برداشتن» lets it go** (UX-11A2, the reviewer's M4
 * on the lapse rule; his answer of 2026-11-19: hold only, D-1037). The judging and the write in one transaction:
 *
 * - **held** only an open plan (`listOpenPlans`: no trade recorded, no closure, not missed) holding no MetaTrader ticket —
 *   one that holds a ticket is the broker's to close (D-359), and the lapse rule never offers it anyway;
 * - **released** whatever became of the plan since — the row stays, its release the last act the rule reads.
 *
 * His fill then reaches the plan as an open plan's always has: the sync's match on his confirm, or the one press on
 * the recorded trade — nothing links by itself (his answer).
 */
export type HoldAnswer = 'held' | 'not-found' | 'not-open' | 'ticketed'
export type ReleaseAnswer = 'released' | 'not-held'

export function holdPlanByHand(db: Db, cardId: string, at: string): HoldAnswer {
  return db.transaction((): HoldAnswer => {
    const card = getCard(db, cardId)
    if (card === null || card.deleted_at !== null) return 'not-found'
    if (card.mt5_ticket !== null) return 'ticketed'
    if (!listOpenPlans(db, card.account_id).some((plan) => plan.id === cardId)) return 'not-open'
    return holdByHand(db, cardId, at) ? 'held' : 'not-found'
  })()
}

export function releasePlanHold(db: Db, cardId: string, at: string): ReleaseAnswer {
  return releaseHandHold(db, cardId, at) ? 'released' : 'not-held'
}

/** The server's sentence for a refusal — shown in a toast (D-818). */
export const HAND_HOLD_REFUSALS: Readonly<Record<Exclude<HoldAnswer | ReleaseAnswer, 'held' | 'released'>, string>> = {
  'not-found': 'this plan is not in the journal',
  'not-open': 'this plan is no longer open',
  ticketed: 'this plan holds its MetaTrader order already — the broker’s state closes it',
  'not-held': 'this plan is not held',
}
