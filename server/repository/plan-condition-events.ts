import { firedInstantMs, PlanConditionEventSchema, type PlanCondition, type PlanConditionEvent } from '../../shared/schemas/plan-condition.ts'
import type { CancelWhen } from '../../shared/executor/protocol.ts'
import type { StructuralTouch } from '../../shared/plan-cancel.ts'
import type { Db } from '../db/connection.ts'

/**
 * **What a #plan's if-then rules met** (migration 0053, SIG-A engine, D-860).
 *
 * - **Append-only.** One insert, and nothing here updates or deletes a row; the account's delete takes them by cascade,
 *   and a card's delete is a mark that leaves them in place. `server/signals/shadow-only.test.ts` holds that no file in
 *   `server/` writes UPDATE or DELETE against the table.
 * - **Once per plan and condition.** The pass reads the plan's whole window every minute, so it meets a fired rule again
 *   and again; the second meeting writes nothing.
 * - Every row passes its schema both ways.
 */
const COLUMNS = 'id, account_id, card_id, symbol, side, condition, invalidation_kind, fired_time, bar_time, level_scaled, price_scaled, price_scale, broker_offset_minutes, broker_day, detected_at, cancel_when' // cancel_when: 0079, a structural cancel's side
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): PlanConditionEvent => PlanConditionEventSchema.parse(row)

/** A rule that fired, kept unless the plan already holds that condition. True when it was new. */
export function addPlanConditionEvent(db: Db, event: PlanConditionEvent): boolean {
  const row = PlanConditionEventSchema.parse(event)
  return db.prepare(`INSERT INTO plan_condition_events (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT (card_id, condition) DO NOTHING`).run(row).changes === 1
}

/**
 * **A plan's structural cancel's touch, as kept** (0079, PLAN-CANCEL-1A) — the level and side it was judged on and the
 * instant it fired (`firedInstantMs`), for the lapse rule (`liveTouchMs`); null when it never was. Once per plan (UNIQUE).
 */
export function structuralTouchOf(db: Db, cardId: string): StructuralTouch | null {
  const row = db.prepare("SELECT level_scaled, cancel_when, fired_time, broker_offset_minutes FROM plan_condition_events WHERE card_id = ? AND condition = 'STRUCTURAL_CANCEL'")
    .get(cardId) as { level_scaled: number | null; cancel_when: CancelWhen | null; fired_time: number; broker_offset_minutes: number } | undefined
  return row === undefined ? null : { level_scaled: row.level_scaled, cancel_when: row.cancel_when, firedMs: firedInstantMs(row) }
}

/** The conditions a plan has already fired — what the pass need not look for again. */
export function firedConditionsOf(db: Db, cardId: string): ReadonlySet<PlanCondition> {
  const rows = db.prepare('SELECT condition FROM plan_condition_events WHERE card_id = ?').all(cardId) as { condition: PlanCondition }[]
  return new Set(rows.map((row) => row.condition))
}

/** One broker day's fired rules on an account, in the order they fired. */
export function listPlanConditionsOfDay(db: Db, accountId: string, brokerDay: string): PlanConditionEvent[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM plan_condition_events WHERE account_id = ? AND broker_day = ? ORDER BY fired_time, rowid`).all(accountId, brokerDay)
  return rows.map(rowOf)
}

/** The fired rules of the given plans, in the order they fired — whatever day each fired on. */
export function listPlanConditionsOfPlans(db: Db, cardIds: readonly string[]): PlanConditionEvent[] {
  if (cardIds.length === 0) return []
  const slots = cardIds.map(() => '?').join(', ')
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM plan_condition_events WHERE card_id IN (${slots}) ORDER BY fired_time, rowid`).all(...cardIds)
  return rows.map(rowOf)
}

/** Every fired rule as a backup holds it, in the order written — one order for one journal. */
export function listAllPlanConditionEvents(db: Db): PlanConditionEvent[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM plan_condition_events ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackPlanConditionEvent(db: Db, event: PlanConditionEvent): void {
  db.prepare(`INSERT INTO plan_condition_events (${COLUMNS}) VALUES (${VALUES})`).run(PlanConditionEventSchema.parse(event))
}
