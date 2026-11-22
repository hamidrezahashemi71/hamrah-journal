import { SignalShadowOutcomeSchema, type SignalShadowOutcome } from '../../shared/schemas/edge-health.ts'
import type { Db } from '../db/connection.ts'

/**
 * **Every shadow signal's own backtest walk** (migration 0063, SIG-C-SHADOW, D-951).
 *
 * - **Insert-only, once per signal** — the weekly pass writes a signal's row once its whole day can be walked, and a
 *   later week writes nothing for it (`ON CONFLICT DO NOTHING`); nothing here updates or deletes a row
 *   (`server/signals/shadow-only.test.ts`). The signal's or the account's delete takes it by cascade.
 * - Machine-written, so not one of the counts the account's delete confirmation names (D-351) — as `signals` (D-856).
 */
const COLUMNS = 'signal_id, account_id, price_scale, day_rule, bt_outcome, bt_fill_time, bt_fill_scaled, bt_exit_time, bt_exit_scaled, bt_leg2_time, lots_hundredths, lots2_hundredths, bt_net_minor, bt_r_hundredths, start_balance_minor, computed_at'
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): SignalShadowOutcome => SignalShadowOutcomeSchema.parse(row)

/** A signal's outcome, kept unless it already has one. True when it was new. */
export function addShadowOutcome(db: Db, outcome: SignalShadowOutcome): boolean {
  return db.prepare(`INSERT INTO signal_shadow_outcomes (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT DO NOTHING`).run(SignalShadowOutcomeSchema.parse(outcome)).changes === 1
}

/** The signals of an account that already have their outcome. */
export function shadowOutcomeSignalsOf(db: Db, accountId: string): ReadonlySet<string> {
  const rows = db.prepare('SELECT signal_id FROM signal_shadow_outcomes WHERE account_id = ?').all(accountId) as { signal_id: string }[]
  return new Set(rows.map((row) => row.signal_id))
}

/** The outcomes of these signals, by signal (SIG-HIST-1, D-1074) — a signal without a row is not in the map. */
export function shadowOutcomesOf(db: Db, signalIds: readonly string[]): ReadonlyMap<string, SignalShadowOutcome> {
  if (signalIds.length === 0) return new Map()
  const rows = db.prepare(`SELECT ${COLUMNS} FROM signal_shadow_outcomes WHERE signal_id IN (${signalIds.map(() => '?').join(', ')})`).all(...signalIds).map(rowOf)
  return new Map(rows.map((row) => [row.signal_id, row]))
}

/** Every outcome as a backup holds it, in the order written. */
export function listAllShadowOutcomes(db: Db): SignalShadowOutcome[] {
  return db.prepare(`SELECT ${COLUMNS} FROM signal_shadow_outcomes ORDER BY rowid`).all().map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackShadowOutcome(db: Db, outcome: SignalShadowOutcome): void {
  db.prepare(`INSERT INTO signal_shadow_outcomes (${COLUMNS}) VALUES (${VALUES})`).run(SignalShadowOutcomeSchema.parse(outcome))
}
