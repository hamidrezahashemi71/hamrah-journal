import { AiQualityLabelSchema, type AiQualityLabel } from '../../shared/schemas/ai-quality-label.ts'
import type { Db } from '../db/connection.ts'

/**
 * **Claude's blind quality labels** (migration 0053, SIG-A engine, D-860).
 *
 * - **Append-only, the first kept.** One insert, and nothing here updates or deletes a row: a later call labels only what
 *   is still unlabelled, and a second label on the same signal or plan writes nothing — no asking again until it says
 *   «high». `server/signals/shadow-only.test.ts` holds that no file in `server/` updates or deletes one.
 * - Every row passes its schema both ways.
 */
const COLUMNS = 'id, account_id, broker_day, signal_id, card_id, label, why, message_id, labelled_at'
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): AiQualityLabel => AiQualityLabelSchema.parse(row)

/** A label, kept unless its signal or plan already holds one. True when it was new. */
export function addQualityLabel(db: Db, label: AiQualityLabel): boolean {
  const row = AiQualityLabelSchema.parse(label)
  return db.prepare(`INSERT INTO ai_quality_labels (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT DO NOTHING`).run(row).changes === 1
}

/** What already holds a label on an account — the quality call asks about nothing in here again. */
export function labelledOf(db: Db, accountId: string): { readonly signals: ReadonlySet<string>; readonly cards: ReadonlySet<string> } {
  const rows = db.prepare('SELECT signal_id, card_id FROM ai_quality_labels WHERE account_id = ?').all(accountId) as { signal_id: string | null; card_id: string | null }[]
  return {
    signals: new Set(rows.flatMap((row) => (row.signal_id === null ? [] : [row.signal_id]))),
    cards: new Set(rows.flatMap((row) => (row.card_id === null ? [] : [row.card_id]))),
  }
}

/** Whether the day's quality call has kept anything — read with the thread's own record of the call (`quality.ts`). */
export function listQualityLabelsOfDay(db: Db, accountId: string, brokerDay: string): AiQualityLabel[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM ai_quality_labels WHERE account_id = ? AND broker_day = ? ORDER BY rowid`).all(accountId, brokerDay)
  return rows.map(rowOf)
}

/** Every label as a backup holds it, in the order written. */
export function listAllQualityLabels(db: Db): AiQualityLabel[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM ai_quality_labels ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackQualityLabel(db: Db, label: AiQualityLabel): void {
  db.prepare(`INSERT INTO ai_quality_labels (${COLUMNS}) VALUES (${VALUES})`).run(AiQualityLabelSchema.parse(label))
}
