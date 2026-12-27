import type { Card } from '../../shared/schemas/card.ts'
import { OFFERED_STATES, PlanInboxRowSchema, wasOffered, type InboxState, type PlanInboxRow } from '../../shared/schemas/plan-inbox.ts'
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

  override readonly coded: WriteRefused['coded']
  constructor(message: string, coded: WriteRefused['coded'] = null) {
    super(message)
    this.coded = coded
  }
}

/** A row whose block has had its answer: a later look brings its size and time up to date, and nothing else of it. */
const FINAL: readonly InboxState[] = ['TAKEN', 'DISMISSED', 'LAPSED']
export const isFinalInboxRow = (row: Pick<PlanInboxRow, 'state'>): boolean => FINAL.includes(row.state)
const listOf = (states: readonly InboxState[]): string => states.map((state) => `'${state}'`).join(', ')

export function getInboxRow(db: Db, file: string): PlanInboxRow | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM plan_inbox WHERE file_name = ?`).get(file)
  return row === undefined ? null : rowOf(row)
}

/** Every file named for a broker's day, by name: the day is in the name, and the clock after it. */
export function listInboxRowsOfDay(db: Db, day: string): PlanInboxRow[] {
  return db.prepare(`SELECT ${COLUMNS} FROM plan_inbox WHERE file_name GLOB ? ORDER BY file_name`).all(`plan-${day.replaceAll('-', '')}-*`).map(rowOf)
}

export function listReadyInboxRows(db: Db): PlanInboxRow[] {
  return db.prepare(`SELECT ${COLUMNS} FROM plan_inbox WHERE state = 'READY' ORDER BY file_name`).all().map(rowOf)
}

/**
 * **What a look read of a file** (D-1270) — a new row, or the file's own row after the file changed. **A block is offered once an
 * account**: one another file offered, or one a card of the account was already made from (in the bin or not), is SEEN_BEFORE —
 * asked here, in the same step as the write, so the table's own index is never met. A final row is never written over.
 */
export function recordInboxRow(db: Db, row: PlanInboxRow): PlanInboxRow {
  const asked = rowOf(row)
  const written = wasOffered(asked.state) && offererOf(db, asked) !== null ? { ...asked, state: 'SEEN_BEFORE' as const } : asked
  const left: unknown = db.prepare(`INSERT INTO plan_inbox (${COLUMNS}) VALUES (${VALUES})
    ON CONFLICT (file_name) DO UPDATE SET ${COLUMNS.split(', ').slice(1).map((name) => `${name} = excluded.${name}`).join(', ')} WHERE plan_inbox.state NOT IN (${listOf(FINAL)})
    RETURNING ${COLUMNS}`).get(written)
  return left === undefined ? stampInboxRow(db, asked) : rowOf(left)
}

/**
 * What a row's block was already offered by on its account: a card, another file's row, or nothing. Every card is asked, a deleted
 * one too: a plan he threw away was still made from this block.
 */
export function offererOf(db: Db, { account_id, block_sha256, file_name }: Pick<PlanInboxRow, 'account_id' | 'block_sha256' | 'file_name'>): PlanInboxRow | 'CARD' | null {
  const asked = { account_id, block_sha256, file_name }
  const made: unknown = db.prepare('SELECT 1 FROM outside_cards AS made JOIN cards AS plan ON plan.id = made.card_id WHERE plan.account_id = @account_id AND made.block_sha256 = @block_sha256 LIMIT 1').get(asked)
  if (made !== undefined) return 'CARD'
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM plan_inbox WHERE account_id = @account_id AND block_sha256 = @block_sha256 AND file_name <> @file_name AND state IN (${listOf(OFFERED_STATES)})`).get(asked)
  return row === undefined ? null : rowOf(row)
}

/** **A block whose file was replaced by another holding it**: the old name's row goes and the new one's is written, in one step. No plan was made of it. */
export function replaceInboxRow(db: Db, gone: string, row: PlanInboxRow): PlanInboxRow {
  return db.transaction(() => {
    db.prepare("DELETE FROM plan_inbox WHERE file_name = ? AND state = 'READY'").run(gone)
    return recordInboxRow(db, row)
  })()
}

/** A file whose row is final, touched since: its size and time alone, so it is not opened again. */
export function stampInboxRow(db: Db, { file_name, size_bytes, mtime_ms }: Pick<PlanInboxRow, 'file_name' | 'size_bytes' | 'mtime_ms'>): PlanInboxRow {
  return rowOf(db.prepare(`UPDATE plan_inbox SET size_bytes = ?, mtime_ms = ? WHERE file_name = ? RETURNING ${COLUMNS}`).get(size_bytes, mtime_ms, file_name))
}

/** A ready file whose day or whose block's expiry has passed. */
export function lapseInboxRow(db: Db, file: string): void {
  moved(db.prepare(`UPDATE plan_inbox SET state = 'LAPSED' WHERE file_name = ? AND state = 'READY' RETURNING ${COLUMNS}`).get(file))
}

/** «کنار گذاشتن» — a ready file of this account; false when it is not one. The file itself is never touched. */
export function dismissInboxRow(db: Db, { file, accountId }: { readonly file: string; readonly accountId: string }): boolean {
  return moved(db.prepare(`UPDATE plan_inbox SET state = 'DISMISSED' WHERE file_name = ? AND account_id = ? AND state = 'READY' RETURNING ${COLUMNS}`).get(file, accountId))
}

/** Whether a row moved, and the row it left parsed. */
const moved = (row: unknown): boolean => row !== undefined && rowOf(row).state !== 'READY'

type Taken = Pick<Card, 'id' | 'account_id'>

/**
 * **A ready file, taken by the plan just made from it** — inside the create's own transaction (D-1262). Only a row of the card's
 * own account that still holds this very block, by the block and not the name: a program may have written it again under another.
 * **One that lapsed while its plan was open in the form is taken too** (his ruling 3,
 * 2026-12-27): the save is allowed and the block is never offered again. One set aside or already taken takes no plan, and the
 * create goes with the refusal: `INBOX_TAKEN` says a plan of it is already saved — a first answer that was lost, most often.
 */
export function takeInboxRow(db: Db, taken: { readonly blockSha: string; readonly card: Taken }): PlanInboxRow {
  const { blockSha, card } = taken
  const row: unknown = db.prepare(`UPDATE plan_inbox SET state = 'TAKEN', card_id = ? WHERE account_id = ? AND block_sha256 = ? AND state IN ('READY', 'LAPSED') RETURNING ${COLUMNS}`)
    .get(card.id, card.account_id, blockSha)
  if (row !== undefined) return rowOf(row)
  assertBlockNotTaken(db, { blockSha, accountId: card.account_id })
  throw new InboxRefused('this plan file is not ready on this account any more — nothing was saved', { code: 'INBOX_GONE', detail: {} })
}

/** Asked before anything else can refuse the create: a first answer that was lost is told as that, whatever has changed since. */
export function assertBlockNotTaken(db: Db, { blockSha, accountId }: { readonly blockSha: string; readonly accountId: string }): void {
  const taken = db.prepare("SELECT 1 FROM plan_inbox WHERE account_id = ? AND block_sha256 = ? AND state = 'TAKEN'").get(accountId, blockSha)
  if (taken !== undefined) throw new InboxRefused('a plan was already saved from this plan file — nothing more was saved', { code: 'INBOX_TAKEN', detail: {} })
}

/** **A plan pasted from a block that also waits in the folder**: its row is taken by it, in the same transaction, so it is not offered again. */
export function takePastedBlock(db: Db, { blockSha, card }: { readonly blockSha: string; readonly card: Taken }): void {
  moved(db.prepare(`UPDATE plan_inbox SET state = 'TAKEN', card_id = ? WHERE account_id = ? AND block_sha256 = ? AND state = 'READY' RETURNING ${COLUMNS}`).get(card.id, card.account_id, blockSha))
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
