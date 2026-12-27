import type { Card } from '../../shared/schemas/card.ts'
import { PlanInboxRowSchema, type PlanInboxRow } from '../../shared/schemas/plan-inbox.ts'
import type { Db } from '../db/connection.ts'
import { WriteRefused } from './refusals.ts'

/**
 * **All SQL for `plan_inbox`** (migration 0098, SCAN-2, D-1261) — one row per file of the plan folder that was read, with what
 * became of it. A resolved row goes with its account (CASCADE); a removed card leaves its row TAKEN with no card (SET NULL).
 */
const COLUMNS = 'file_name, size_bytes, mtime_ms, block_sha256, state, refusal, age_seconds, seen_at, card_id, account_id'
const VALUES = COLUMNS.split(', ').map((name) => `@${name}`).join(', ')

const rowOf = (row: unknown): PlanInboxRow => PlanInboxRowSchema.parse(row)

export class InboxRefused extends WriteRefused {
  override name = 'InboxRefused'
}

/**
 * **A ready file, taken by the plan just made from it** — inside the create's own transaction (D-1262). Only a READY row of the
 * card's own account that still holds this very block: a file read again since, set aside, lapsed or already taken takes no
 * plan, and the create goes with the refusal.
 */
export function takeInboxRow(db: Db, taken: { readonly file: string; readonly blockSha: string; readonly card: Pick<Card, 'id' | 'account_id'> }): PlanInboxRow {
  const { file, blockSha, card } = taken
  const row: unknown = db.prepare(`UPDATE plan_inbox SET state = 'TAKEN', card_id = ? WHERE file_name = ? AND account_id = ? AND block_sha256 = ? AND state = 'READY' RETURNING ${COLUMNS}`)
    .get(card.id, file, card.account_id, blockSha)
  if (row !== undefined) return rowOf(row)
  throw new InboxRefused('this plan file is not ready on this account any more — nothing was saved')
}

/** Every row as a backup holds it — by file name, so two backups of one journal are byte-equal. */
export function listAllInboxRows(db: Db): PlanInboxRow[] {
  return db.prepare(`SELECT ${COLUMNS} FROM plan_inbox ORDER BY file_name`).all().map(rowOf)
}

/**
 * **The table emptied, by a restore alone**, before the backup's rows go in: a refused file's row has no account, so no
 * account's delete takes it — left behind, it would outlive the journal it belonged to, and refuse its own row coming back.
 */
export function deleteEveryInboxRow(db: Db): void {
  db.prepare('DELETE FROM plan_inbox').run()
}

/** A row as it was, by a restore — a plain INSERT, after the account and the card it may name. */
export function putBackInboxRow(db: Db, row: PlanInboxRow): void {
  db.prepare(`INSERT INTO plan_inbox (${COLUMNS}) VALUES (${VALUES})`).run(rowOf(row))
}
