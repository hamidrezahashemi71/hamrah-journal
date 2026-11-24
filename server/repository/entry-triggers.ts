import { EntryTriggerRowSchema, type EntryTrigger, type EntryTriggerRow } from '../../shared/schemas/entry-trigger.ts'
import type { Db } from '../db/connection.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/**
 * **What brought him in — «چه چیزی مرا وارد کرد؟»** (migration 0076, HOUG-1, D-1024), on each trade the dialog answers —
 * every leg of the trades that closed together since UX-12 item 8 (D-1094), a position's first leg before it.
 *
 * - **Written once.** `recordEntryTrigger` inserts and never overwrites (`ON CONFLICT DO NOTHING`): a second press
 *   changes nothing and says so, and the route answers it 409. The table's trigger refuses every UPDATE besides — the
 *   backstop, never the path. Nothing here updates or deletes a row: the card's permanent delete and the account's take
 *   them by cascade, and a card's delete is a mark that leaves them for its restore. `trade-context-frozen.test.ts` holds
 *   that no other file in `server/` writes to the table but to put back a restore's rows.
 * - **Not a save of the card**: no revision, no `updated_at`, and so never a #live (D-911).
 * - **His, never the mechanical player's** (`refuseOwnerOnTwinCard`, SIM-4), as 0060's answers are.
 * - Every row passes its schema both ways.
 */
const COLUMNS = ['card_id', 'account_id', 'entry_trigger', 'answered_at'].join(', ')
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): EntryTriggerRow => EntryTriggerRowSchema.parse(row)

/** `RECORDED` when this was the position's first answer; `ALREADY` when it had one — and then nothing was written. */
export type TriggerRecord = 'RECORDED' | 'ALREADY'

/**
 * **The one write — for the trades answered together, in one transaction** (UX-12 item 8, D-1094). The route has already
 * held every card (in the journal, a kind that is asked, MetaTrader's, one account: `groupRefusal`). Each card without an
 * answer takes the row; one that had one keeps it. A refusal of any card (the mechanical player's) or any throw rolls
 * back every row written in it: all or none.
 */
export function recordEntryTriggers(db: Db, rows: readonly EntryTriggerRow[]): TriggerRecord {
  const insert = db.prepare(`INSERT INTO entry_triggers (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT (card_id) DO NOTHING`)
  return db.transaction((): TriggerRecord => {
    for (const row of rows) refuseOwnerOnTwinCard(db, row.card_id, 'owner')
    let recorded = 0
    for (const row of new Map(rows.map((one) => [one.card_id, one])).values()) recorded += insert.run(rowOf(row)).changes
    return recorded > 0 ? 'RECORDED' : 'ALREADY'
  })()
}

/** One card's answer — the list's write with one row. */
export function recordEntryTrigger(db: Db, row: EntryTriggerRow): TriggerRecord {
  return recordEntryTriggers(db, [row])
}

/** The answers of the given cards, by card id — what the day read and the dialog's read draw. A card never answered has none. */
export function entryTriggersOfCards(db: Db, cardIds: readonly string[]): ReadonlyMap<string, EntryTrigger> {
  if (cardIds.length === 0) return new Map()
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM entry_triggers WHERE card_id IN (${cardIds.map(() => '?').join(', ')}) ORDER BY rowid`).all(...cardIds)
  return new Map(rows.map(rowOf).map((row) => [row.card_id, row.entry_trigger]))
}

/** One card's row as it is held — the answer route's reply, which names what is stored, not what was sent. */
export function entryTriggerRowOf(db: Db, cardId: string): EntryTriggerRow | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM entry_triggers WHERE card_id = ?`).get(cardId)
  return row === undefined ? null : rowOf(row)
}

/** Every row as a backup holds it, in the order written. */
export function listAllEntryTriggers(db: Db): EntryTriggerRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM entry_triggers ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackEntryTrigger(db: Db, row: EntryTriggerRow): void {
  db.prepare(`INSERT INTO entry_triggers (${COLUMNS}) VALUES (${VALUES})`).run(rowOf(row))
}
