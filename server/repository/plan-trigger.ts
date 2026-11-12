import { triggerRefusal, untriggerRefusal } from '../../shared/plan-trigger.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { getCard, WriteRefused } from './cards.ts'
import { planWasSent } from './executor-orders.ts'
import { listOpenPlans } from './open-plans.ts'

/**
 * All SQL for a prep-born #plan's «تریگر زد» (UX-8 A2, migration 0068, D-978) — the one writer of `cards.triggered_at`:
 * the create, the patch and the repository's UPDATE leave it out (`NEVER_UPDATED`).
 *
 * **Prep-born is `cards.trigger_required`, written once at the create** and judged here when it is asked for: only a
 * create that names a prep run's card may carry it. Read off the link instead, it was lifted by a patch, a detach or a
 * purge of the prep card, and put on an ordinary plan by the 90-minute auto-link (data-integrity-reviewer, M1/M2).
 *
 * Not a card edit, as «نمایش روی چارت» is not: `updated_at` does not move and no revision is written — the stamp is shown
 * on the card itself («تریگر: 10:42»). Instants arrive as arguments; this layer has no clock.
 */
export class TriggerRefused extends WriteRefused {
  override name = 'TriggerRefused'
}

/** The card a prep run made — «پرپ خودکار 09:30». */
function isPrepCard(db: Db, cardId: string | null): boolean {
  return cardId !== null && db.prepare('SELECT 1 FROM prep_runs WHERE card_id = ?').get(cardId) !== undefined
}

/**
 * **A create that asks for the trigger lock names the prep card it was made from** — «ساخت #plan» on a prep level sends
 * both. Judged on the link as sent, before the auto-link could add one; anything else is refused, never quietly dropped
 * (a dropped flag would be a plan sendable before its trigger).
 */
export function assertTriggerRequiredAllowed(db: Db, input: Pick<Card, 'trigger_required' | 'analysis_card_id'>): void {
  if (input.trigger_required === 1 && !isPrepCard(db, input.analysis_card_id)) {
    throw new TriggerRefused('a plan waits for its trigger only when it is made from a prep card «پرپ خودکار 09:30»')
  }
}

/** «تریگر زد»: only on an open plan made from a prep level and not stamped yet (`triggerRefusal`), in UTC. */
export function markTriggered(db: Db, cardId: string, atUtc: string): Card {
  return db.transaction(() => {
    const card = getCard(db, cardId)
    if (card === null) throw new TriggerRefused(`the plan ${cardId} is not in the journal`)
    const open = listOpenPlans(db, card.account_id).some((plan) => plan.id === card.id)
    const refusal = triggerRefusal({ ...card, open })
    if (refusal !== null) throw new TriggerRefused(refusal)
    db.prepare(`UPDATE cards SET triggered_at = ? WHERE id = ? AND ${visible('live')}`).run(atUtc, cardId)
    return getCard(db, cardId) as Card
  })()
}

/** His undo: the stamp taken back — refused once a request for the plan reached the EA (`untriggerRefusal`). */
export function unmarkTriggered(db: Db, cardId: string): Card {
  return db.transaction(() => {
    const card = getCard(db, cardId)
    if (card === null) throw new TriggerRefused(`the plan ${cardId} is not in the journal`)
    const refusal = untriggerRefusal({ ...card, had_order: planWasSent(db, cardId) })
    if (refusal !== null) throw new TriggerRefused(refusal)
    db.prepare(`UPDATE cards SET triggered_at = NULL WHERE id = ? AND ${visible('live')}`).run(cardId)
    return getCard(db, cardId) as Card
  })()
}
