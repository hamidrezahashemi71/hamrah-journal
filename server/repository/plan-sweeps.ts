import { PlanSweepSchema, type PlanSweep } from '../../shared/schemas/plan-sweep.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **All SQL for `plan_sweeps`** (migration 0044, PLAN-SWEEP) — what the day's first open decided about a plan left
 * open from an earlier broker day. A record of the decision, written in the same transaction as the withdrawal or the
 * mark it accompanies (`plan-sweep-apply.ts`); this file never withdraws or marks anything itself.
 *
 * **A row is read only while its decision is still in force** (data-integrity-reviewer, M7): he can take a withdrawal
 * back («باز کردن دوباره») or a mark («برگرداندن»), and the row stays as the record it is — but the card's «خودکار …»
 * line, the review's counts and the urge gate's exclusion follow the plan's state, not the row. A decision is in force
 * while the withdrawal or the mark it made is still there, made at its own instant (to the second: the closure's
 * stamp carries no milliseconds).
 */
const COLUMNS = 'card_id, account_id, broker_day, choice, actor, at'
const SWEEP_COLUMNS = COLUMNS.split(', ').map((column) => `sweep.${column}`).join(', ')

/** Its instant against another's, to the second — `nowIsoWithOffset` writes none of the milliseconds `at` holds. */
const SAME_INSTANT = (other: string): string => `abs(unixepoch(${other}, 'subsec') - unixepoch(sweep.at, 'subsec')) < 1`

/** `sweep` is still what stands: its withdrawal not reopened, its mark not taken back. Bound to `sweep` and `card`. */
export const SWEEP_IN_FORCE = `(
  (sweep.choice = 'MISSED' AND card.missed_at IS NOT NULL AND ${SAME_INSTANT('card.missed_at')})
  OR (sweep.choice = 'WITHDRAWN' AND EXISTS (SELECT 1 FROM plan_closures AS closure
        WHERE closure.card_id = sweep.card_id AND closure.source = 'WITHDRAWN' AND ${SAME_INSTANT('closure.closed_at')}))
)`

const rowOf = (row: unknown): PlanSweep => PlanSweepSchema.parse(row)

/**
 * One decision per plan and day: a second on the same day — he reopened it and the sweep decided again — replaces the
 * first, so a reopened plan is never stuck on the key (M7). A restore inserts each row once (`putBackPlanSweep`).
 */
export function addPlanSweep(db: Db, sweep: PlanSweep): PlanSweep {
  const row = PlanSweepSchema.parse(sweep)
  db.prepare(
    `INSERT INTO plan_sweeps (${COLUMNS}) VALUES (@card_id, @account_id, @broker_day, @choice, @actor, @at)
     ON CONFLICT (card_id, broker_day) DO UPDATE SET choice = excluded.choice, actor = excluded.actor, at = excluded.at`,
  ).run(row)
  return row
}

/** The plans he kept open today — not listed again until a later day. */
export function keptToday(db: Db, accountId: string, day: string): Set<string> {
  const rows = db.prepare(`SELECT card_id FROM plan_sweeps WHERE account_id = ? AND broker_day = ? AND choice = 'KEPT'`).all(accountId, day) as { card_id: string }[]
  return new Set(rows.map((row) => row.card_id))
}

/** The sweep rows still in force for any of these plans — the day's cards' «خودکار …» lines and the review's counts. */
export function listClosingSweepsOfCards(db: Db, cardIds: readonly string[]): PlanSweep[] {
  if (cardIds.length === 0) return []
  const rows: unknown[] = db
    .prepare(
      `SELECT ${SWEEP_COLUMNS} FROM plan_sweeps AS sweep JOIN cards AS card ON card.id = sweep.card_id
        WHERE sweep.card_id IN (${cardIds.map(() => '?').join(', ')}) AND ${visible('live', 'card')} AND ${SWEEP_IN_FORCE}
        ORDER BY sweep.card_id, sweep.broker_day`,
    )
    .all(...cardIds)
  return rows.map(rowOf)
}

/** Every row as a backup holds it — ordered so two backups of one journal are byte-equal. */
export function listAllPlanSweeps(db: Db): PlanSweep[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM plan_sweeps ORDER BY account_id, broker_day, card_id`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — inserted plain: a file holding one plan's day twice is refused before (`executorIssues`). */
export function putBackPlanSweep(db: Db, sweep: PlanSweep): void {
  db.prepare(`INSERT INTO plan_sweeps (${COLUMNS}) VALUES (@card_id, @account_id, @broker_day, @choice, @actor, @at)`).run(PlanSweepSchema.parse(sweep))
}
