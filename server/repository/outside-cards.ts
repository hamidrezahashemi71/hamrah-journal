import { OutsideCardSchema, type OutsideCard } from '../../shared/schemas/outside-card.ts'
import type { Db } from '../db/connection.ts'

/**
 * **All SQL for `outside_cards`** (migration 0098, SCAN-2, D-1261) — the cards born from outside text, one row each, written
 * once and never updated: no function here updates or deletes one. It goes with its card's removal (CASCADE); the bin keeps it.
 */
const COLUMNS = 'card_id, source, format_version, scan_id, block_sha256, read_written_broker, read_tick_broker, m1_closed_broker, m5_closed_broker, chat_clock, age_seconds, seen_at'
const VALUES = COLUMNS.split(', ').map((name) => `@${name}`).join(', ')

const rowOf = (row: unknown): OutsideCard => OutsideCardSchema.parse(row)

/** What the card was born from, or null for one written here. */
export function getOutsideCard(db: Db, cardId: string): OutsideCard | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM outside_cards WHERE card_id = ?`).get(cardId)
  return row === undefined ? null : rowOf(row)
}

/** Every row as a backup holds it — by card, so two backups of one journal are byte-equal. */
export function listAllOutsideCards(db: Db): OutsideCard[] {
  return db.prepare(`SELECT ${COLUMNS} FROM outside_cards ORDER BY card_id`).all().map(rowOf)
}

/** A row as it was, by a restore — a plain INSERT, after the card it names; a second row of one card is loud. */
export function putBackOutsideCard(db: Db, row: OutsideCard): void {
  db.prepare(`INSERT INTO outside_cards (${COLUMNS}) VALUES (${VALUES})`).run(rowOf(row))
}
