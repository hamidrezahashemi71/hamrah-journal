import { PlanHandHoldSchema, type PlanHandHold } from '../../shared/schemas/plan-hand-hold.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/**
 * **All SQL for `plan_hand_holds`** (migration 0078, UX-11A2; D-1037) — a plan he says he placed by hand in MetaTrader,
 * held open against the lapse rule. One row per plan, kept after a release.
 *
 * - **Each write is one statement** (scope-warden's condition): the hold is an upsert — a second press holds again,
 *   `held_at` now and the release cleared — and the release sets `released_at` on a held row only. Which plan may be
 *   held (open, no MetaTrader ticket) is the caller's, judged in the same transaction (`server/plan-lapse/hand-holds.ts`).
 * - **Not a save of the card**: no revision, no `updated_at` (scope-warden's cut — a hold is a flag, not an edit).
 * - **His, never the mechanical player's** (`refuseOwnerOnTwinCard`, SIM-4).
 * - Instants arrive as arguments — this layer has no clock. Every row passes its schema both ways.
 */
const COLUMNS = ['card_id', 'account_id', 'held_at', 'released_at'].join(', ')

const rowOf = (row: unknown): PlanHandHold => PlanHandHoldSchema.parse(row)

/**
 * «دستی گذاشتم»: held from `at`, whatever was before — a released row is held again. The row's account is its card's,
 * read in the same statement, never handed in (data-integrity-reviewer's M4: a mismatched one would refuse every later
 * backup). False when there is no such card in the journal — a deleted one is not held — and nothing is written.
 */
export function holdByHand(db: Db, cardId: string, at: string): boolean {
  refuseOwnerOnTwinCard(db, cardId, 'owner')
  return db.prepare(
    `INSERT INTO plan_hand_holds (card_id, account_id, held_at, released_at) SELECT id, account_id, ?, NULL FROM cards WHERE id = ? AND ${visible('live')}
     ON CONFLICT (card_id) DO UPDATE SET held_at = excluded.held_at, released_at = NULL`,
  ).run(at, cardId).changes === 1
}

/**
 * «برداشتن»: the held row released at `at` — never before it was held (a clock stepped back since the hold reads as a
 * release at the hold itself: the reviewer's m3). False when the plan was not held — nothing written. The ISO `…Z`
 * texts of one writer compare as their instants.
 */
export function releaseHandHold(db: Db, cardId: string, at: string): boolean {
  refuseOwnerOnTwinCard(db, cardId, 'owner')
  return db.prepare('UPDATE plan_hand_holds SET released_at = max(?, held_at) WHERE card_id = ? AND released_at IS NULL').run(at, cardId).changes === 1
}

/** The rows of the given plans, by plan id — what the day read and the lapse pass read. A plan never held has none. */
export function handHoldsOf(db: Db, cardIds: readonly string[]): ReadonlyMap<string, PlanHandHold> {
  if (cardIds.length === 0) return new Map()
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM plan_hand_holds WHERE card_id IN (${cardIds.map(() => '?').join(', ')})`).all(...cardIds)
  return new Map(rows.map(rowOf).map((row) => [row.card_id, row]))
}

/** Every row as a backup holds it — ordered so two backups of one journal are byte-equal. */
export function listAllHandHolds(db: Db): PlanHandHold[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM plan_hand_holds ORDER BY account_id, card_id`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a second row for a plan. */
export function putBackHandHold(db: Db, row: PlanHandHold): void {
  const held = rowOf(row)
  db.prepare(`INSERT INTO plan_hand_holds (${COLUMNS}) VALUES (@card_id, @account_id, @held_at, @released_at)`).run(held)
}
