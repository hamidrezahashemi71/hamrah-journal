import { PLAN_CLOSURE_FIELD } from '../../shared/card-revisions/fields.ts'
import { missedRefusal, unmissRefusal } from '../../shared/plan-missed.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { HypoOutcome } from '../../shared/schemas/missed-facts.ts'
import { isNotTaken } from '../../shared/scenarios/standing.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS } from './card-columns.ts'
import { appendRevision, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { getCard, WriteRefused } from './cards.ts'
import { getClosure } from './plan-closures.ts'
import { SWEEP_IN_FORCE } from './plan-sweeps.ts'
import { listScenarioMembers } from './scenario-groups.ts'

/**
 * All SQL for a plan's «از دست رفت» (0043, GREEN-3 B, D-685) — `cards.missed_at` and the verdict beside it. The only
 * writer of the three columns: the create, the patch and the repository's UPDATE leave them out (`NEVER_UPDATED`).
 *
 * Not a card edit, as ★ is not (D-594): `updated_at` does not move, so a sync's fingerprint of the plan is untouched.
 * The mark and its undo are a line of the plan's history all the same — «وضعیت پلن», as a withdrawal is (`MISSED`).
 * Instants arrive as arguments — this layer has no clock.
 */

export class MissedRefused extends WriteRefused {
  override name = 'MissedRefused'
}

/** The history's word for the mark, on the «وضعیت پلن» line beside `WITHDRAWN` and `BROKER`. */
export const MISSED_STATUS = 'MISSED'

/** What a plan has become since, by the facts its state is derived from — the mark's refusal and the verdict's alike. */
function becameOf(db: Db, card: Card): { closed: boolean; recorded: boolean; not_taken: boolean } {
  return {
    closed: getClosure(db, card.id) !== null,
    recorded: db.prepare(`SELECT 1 FROM cards WHERE from_plan_card_id = ? AND ${visible('live')}`).get(card.id) !== undefined,
    not_taken: card.scenario_group_id !== null && isNotTaken(listScenarioMembers(db, card.account_id), card.id),
  }
}

/**
 * **Whether a marked plan is still missed** — marked, and since neither filled, closed nor decided by its alternative.
 * The verdict is read only for such a plan: one that was taken after all is not a missed setup (`data-integrity-reviewer`).
 */
export function stillMissed(db: Db, card: Card): boolean {
  if (card.missed_at === null || card.deleted_at !== null) return false
  const became = becameOf(db, card)
  return !became.closed && !became.recorded && !became.not_taken
}

/** «از دست رفت»: only on an open plan (`missedRefusal`). Any verdict left from an earlier mark is cleared with it. */
export function markMissed(db: Db, cardId: string, at: { utc: string; withOffset: string }, written: WrittenBy): Card {
  return db.transaction(() => {
    const card = getCard(db, cardId)
    if (card === null) throw new MissedRefused(`the plan ${cardId} is not in the journal`)
    const refusal = missedRefusal({ ...card, ...becameOf(db, card) })
    if (refusal !== null) throw new MissedRefused(refusal)
    db.prepare(`UPDATE cards SET missed_at = ?, hypo_outcome = NULL, hypo_at = NULL WHERE id = ? AND ${visible('live')}`).run(at.utc, cardId)
    appendRevision(db, { cardId, written, at: at.withOffset, changes: [{ field: PLAN_CLOSURE_FIELD, from: null, to: MISSED_STATUS }] })
    return getCard(db, cardId) as Card
  })()
}

/** The mark taken back: the plan is open again, and its verdict goes with the mark. */
export function unmarkMissed(db: Db, cardId: string, at: string, written: WrittenBy): Card {
  return db.transaction(() => {
    const card = getCard(db, cardId)
    if (card === null) throw new MissedRefused(`the plan ${cardId} is not in the journal`)
    const refusal = unmissRefusal(card)
    if (refusal !== null) throw new MissedRefused(refusal)
    db.prepare(`UPDATE cards SET missed_at = NULL, hypo_outcome = NULL, hypo_at = NULL WHERE id = ? AND ${visible('live')}`).run(cardId)
    appendRevision(db, { cardId, written, at, changes: [{ field: PLAN_CLOSURE_FIELD, from: MISSED_STATUS, to: null }] })
    return getCard(db, cardId) as Card
  })()
}

/**
 * **The verdict, once** — only onto a plan still marked missed and still unread, so a reading that raced an undo or a
 * second reading writes nothing. Returns whether it was written.
 */
export function setHypoOutcome(db: Db, cardId: string, outcome: HypoOutcome, barAtUtc: string): boolean {
  const info = db
    .prepare(`UPDATE cards SET hypo_outcome = ?, hypo_at = ? WHERE id = ? AND missed_at IS NOT NULL AND hypo_outcome IS NULL AND ${visible('live')}`)
    .run(outcome, barAtUtc, cardId)
  return info.changes === 1
}

// The marks that open «حس جبران؟». A plan the morning's sweep marked (PLAN-SWEEP, D-705) is yesterday's setup decided
// today, not a setup he just watched go: it never opens it. His own «از دست رفت» on today's plan still does.
// Only the sweep's mark still in force is left out (M7): taken back and marked again by him, it is his.
const URGE_MARKS = `FROM cards AS card WHERE card.account_id = ? AND card.missed_at IS NOT NULL AND ${visible('live', 'card')}
                 AND NOT EXISTS (SELECT 1 FROM plan_sweeps AS sweep WHERE sweep.card_id = card.id AND ${SWEEP_IN_FORCE})`

/** The latest «از دست رفت» of the account's live plans, or null — what the urge window is measured from (D-685). */
export function lastMissedAt(db: Db, accountId: string): string | null {
  const row = db.prepare(`SELECT MAX(card.missed_at) AS at ${URGE_MARKS}`).get(accountId) as { at: string | null }
  return row.at
}

/** Every such mark of the account, oldest first — what `gatesAt` reads the window at a past fill from (D-894). */
export function listUrgeMarks(db: Db, accountId: string): string[] {
  return (db.prepare(`SELECT card.missed_at AS at ${URGE_MARKS} ORDER BY card.missed_at, card.id`).all(accountId) as { at: string }[]).map((row) => row.at)
}

/** The account's live missed plans of a day, in the order written — the day review's and day.md's. */
export function listMissedPlans(db: Db, accountId: string, day: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day = ? AND missed_at IS NOT NULL AND ${visible('live')} ORDER BY unixepoch(occurred_at, 'subsec'), sort_index, id`)
    .all(accountId, day)
  return rows.map((row) => cardOfRow(row))
}
