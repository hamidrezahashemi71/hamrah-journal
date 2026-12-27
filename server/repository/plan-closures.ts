import { isClosable } from '../../shared/card-kinds/link.ts'
import { reopenRefusal, withdrawalRefusal } from '../../shared/plan-closure.ts'
import { OWN_CLOSURE_SOURCES, PlanClosureSchema, type BrokerClosure, type OwnClosureSource, type PlanClosure } from '../../shared/schemas/plan-closure.ts'
import type { Db } from '../db/connection.ts'
import { PLAN_CLOSURE_FIELD, PLAN_EXTENDED_FIELD } from '../../shared/card-revisions/fields.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard, updateCard, WriteRefused } from './cards.ts'

/**
 * All SQL for `plan_closures` (migration 0015; written from day 23B-5, D-359; widened by 0077) — a plan closed by the
 * broker's order state, withdrawn by him, expired, or closed by itself, each as its evidence allows. A plan is open while
 * no closure holds it (`listOpenPlans`).
 *
 * What a CHECK cannot say — the card is a plan (it cannot read another table), it is live, it holds the order the
 * broker closed — is refused here, by name, as `createCard` refuses a link. Every insert is plain: the UNIQUE on
 * `card_id` refuses a second closure loudly, never `OR IGNORE`. Ids and instants arrive as arguments — this layer has
 * no clock and makes no ids.
 */

const COLUMNS = 'id, card_id, source, order_ticket, order_state, broker_time, closed_at, created_at'

export class ClosureRefused extends WriteRefused {
  override name = 'ClosureRefused'
}

export function getClosure(db: Db, cardId: string): PlanClosure | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM plan_closures WHERE card_id = ?`).get(cardId)
  return row === undefined ? null : PlanClosureSchema.parse(row)
}

/** The closures of these cards — one query for a day's cards, as `listImagesByCards` reads their images. */
export function listClosuresByCards(db: Db, cardIds: readonly string[]): PlanClosure[] {
  if (cardIds.length === 0) return []
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM plan_closures WHERE card_id IN (${cardIds.map(() => '?').join(', ')}) ORDER BY card_id`)
    .all(...cardIds)
  return rows.map((row) => PlanClosureSchema.parse(row))
}

/** Every closure, for a backup — ordered by id so two backups of one journal are byte-equal (`listAllCards`' reason). */
export function listAllClosures(db: Db): PlanClosure[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM plan_closures ORDER BY id`).all()
  return rows.map((row) => PlanClosureSchema.parse(row))
}

/** The live plans of an account a closure holds — the sync's "already closed" (23B-5). */
export function closedPlanIds(db: Db, accountId: string): string[] {
  const rows = db
    .prepare(
      `SELECT closure.card_id AS id FROM plan_closures AS closure JOIN cards AS plan ON plan.id = closure.card_id
        WHERE plan.account_id = ? AND ${visible('live', 'plan')} ORDER BY closure.card_id`,
    )
    .all(accountId) as { id: string }[]
  return rows.map((row) => row.id)
}

/**
 * **The broker ended the order this plan holds** — written by a sync's confirm, inside its transaction. The plan must be
 * live, a plan, and hold exactly the order named: evidence about one order is never written onto a card about another.
 */
export function insertBrokerClosure(db: Db, closure: Omit<BrokerClosure, 'source'>, written: WrittenBy): PlanClosure {
  const card = getCard(db, closure.card_id)
  if (card === null || card.deleted_at !== null) throw new ClosureRefused(`the plan ${closure.card_id} is not in the journal`)
  if (!isClosable(card.kind)) throw new ClosureRefused(`${closure.card_id} is not a plan, and only a plan is closed`)
  if (card.mt5_ticket !== closure.order_ticket) {
    throw new ClosureRefused(`the plan ${closure.card_id} holds ${card.mt5_ticket ?? 'no ticket'}, not ${closure.order_ticket}`)
  }
  return db.transaction(() => closed(db, insert(db, { ...closure, source: 'BROKER' }), written))()
}

/** "I withdrew this plan" (spec §6): only on a live plan holding no ticket, not closed, with no trade recorded from it. */
export function withdrawPlan(db: Db, cardId: string, ids: { id: string; at: string }, written: WrittenBy): PlanClosure {
  return closeOwn(db, cardId, 'WITHDRAWN', ids, written)
}

/**
 * **A closure without evidence** — «کنار گذاشتم» (WITHDRAWN), «منقضی شد» (EXPIRED, his press or the journal's) or a plan
 * that closed by itself (LAPSED, the lapse pass's) — judged by one rule (`withdrawalRefusal`, UX-11A1, D-1029): a live
 * plan holding no ticket, not closed, with no trade recorded from it. One transaction with its revision line, whose
 * `written` says whose it was. `closedAt` is the moment it closed when that is not the moment it is written — the
 * lapse rule's (D-1030): a journal that was off writes it later, at `at`; its revision line is `at`'s.
 */
export function closeOwn(db: Db, cardId: string, source: OwnClosureSource, ids: { id: string; at: string; closedAt?: string }, written: WrittenBy): PlanClosure {
  const card = getCard(db, cardId)
  if (card === null) throw new ClosureRefused(`the plan ${cardId} is not in the journal`)
  const refusal = withdrawalRefusal({ ...card, closed: getClosure(db, cardId) !== null, recorded: isRecorded(db, cardId) })
  if (refusal !== null) throw new ClosureRefused(refusal)
  const row: PlanClosure = {
    id: ids.id, card_id: cardId, source, order_ticket: null, order_state: null, broker_time: null,
    closed_at: ids.closedAt ?? ids.at, created_at: ids.at,
  }
  return db.transaction(() => closed(db, insert(db, row), written))()
}

/** A live trade is recorded from this plan. */
export const isRecorded = (db: Db, cardId: string): boolean =>
  db.prepare(`SELECT 1 FROM cards WHERE from_plan_card_id = ? AND ${visible('live')}`).get(cardId) !== undefined

const OWN_SOURCES = OWN_CLOSURE_SOURCES.map((source) => `'${source}'`).join(', ')

/** "Reopen": undoes a closure without evidence — his, an expiry, or the journal's — never a broker closure (`reopenRefusal`). */
export function reopenPlan(db: Db, cardId: string, written: WrittenBy, at: string): void {
  const closure = getClosure(db, cardId)
  const refusal = reopenRefusal(closure)
  if (refusal !== null || closure === null) throw new ClosureRefused(refusal ?? 'this plan is not closed')
  db.transaction(() => {
    db.prepare(`DELETE FROM plan_closures WHERE card_id = ? AND source IN (${OWN_SOURCES})`).run(cardId)
    appendRevision(db, { cardId, written, at, changes: [{ field: PLAN_CLOSURE_FIELD, from: closure.source, to: null }] })
  })()
}

/**
 * **«تمدید…»** (SCAN-2, D-1268): the closure lifted when one holds it, as `reopenPlan` lifts it, and the plan's «ساعت انقضا» set — one
 * transaction and one line of its history, which says it was an extension and to when. The line is also what the lapse rule reads as
 * his last act (`lastReopenOf`), on a plan still open as on a closed one. Whether it may is `extend.ts`'s, judged before.
 */
export function extendPlan(db: Db, cardId: string, minute: number, written: { readonly by: 'owner' }, at: string): Card {
  return db.transaction(() => {
    const closure = getClosure(db, cardId)
    if (closure !== null) {
      const refusal = reopenRefusal(closure)
      if (refusal !== null) throw new ClosureRefused(refusal)
      db.prepare(`DELETE FROM plan_closures WHERE card_id = ? AND source IN (${OWN_SOURCES})`).run(cardId)
    }
    const lifted = closure === null ? [] : [{ field: PLAN_CLOSURE_FIELD, from: closure.source, to: null }]
    const join = appendRevision(db, { cardId, written, at, changes: [...lifted, { field: PLAN_EXTENDED_FIELD, from: null, to: minute }] })
    const card = updateCard(db, cardId, { plan_expiry_broker_minute: minute }, at, { ...written, join })
    if (card === null) throw new ClosureRefused(`the plan ${cardId} is not in the journal`)
    return card
  })()
}

/**
 * **A plan's closure is a line of its history** (FIELD-1E, owner's answer to Q3): `plan_closure` from open to the
 * closure's source, by the broker (`sync`) or by him (`owner`). Appended beside the insert, in one transaction with it.
 */
function closed(db: Db, closure: PlanClosure, written: WrittenBy): PlanClosure {
  appendRevision(db, { cardId: closure.card_id, written, at: closure.created_at, changes: [{ field: PLAN_CLOSURE_FIELD, from: null, to: closure.source }] })
  return closure
}

/** A backup's closure, put back as it was — after its card, inside the restore's transaction. */
export function putBackClosure(db: Db, closure: PlanClosure): void {
  insert(db, closure)
}

function insert(db: Db, closure: PlanClosure): PlanClosure {
  const row = PlanClosureSchema.parse(closure)
  db.prepare(
    `INSERT INTO plan_closures (${COLUMNS})
     VALUES (@id, @card_id, @source, @order_ticket, @order_state, @broker_time, @closed_at, @created_at)`,
  ).run(row)
  return row
}
