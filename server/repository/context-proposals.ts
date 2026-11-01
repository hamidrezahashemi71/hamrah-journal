import { ContextProposalRowSchema, type ContextProposalRow } from '../../shared/schemas/signal.ts'
import type { Db } from '../db/connection.ts'

/**
 * **The 09:30 context proposals** (migration 0052, SIG-A item 1, D-855) — one per account per broker day, never changed.
 *
 * A proposal is a reading of the morning's bars, not his call: accepting one writes a normal `day_contexts` row through
 * CTX-1's own route, and nothing here touches that table. The account's delete takes them by cascade.
 */
const COLUMNS = 'id, account_id, broker_day, symbol, label, ratio_bp, move_atr_hundredths, m5_bars, computed_at'
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): ContextProposalRow => ContextProposalRowSchema.parse(row)

/** The day's proposal, kept unless the day already has one. True when it was new. */
export function addContextProposal(db: Db, proposal: ContextProposalRow): boolean {
  const row = ContextProposalRowSchema.parse(proposal)
  return db.prepare(`INSERT INTO context_proposals (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT (account_id, broker_day) DO NOTHING`).run(row).changes === 1
}

export function getContextProposal(db: Db, accountId: string, brokerDay: string): ContextProposalRow | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM context_proposals WHERE account_id = ? AND broker_day = ?`).get(accountId, brokerDay)
  return row === undefined ? null : rowOf(row)
}

/** The symbol of the account's newest proposal — the SP2L series SIG-A keeps (D-859), which SIG-C runs on. */
export function latestProposalSymbol(db: Db, accountId: string): string | null {
  const row = db.prepare('SELECT symbol FROM context_proposals WHERE account_id = ? ORDER BY broker_day DESC LIMIT 1').get(accountId) as { symbol: string } | undefined
  return row?.symbol ?? null
}

/** Every proposal as a backup holds it, in the order written. */
export function listAllContextProposals(db: Db): ContextProposalRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM context_proposals ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackContextProposal(db: Db, proposal: ContextProposalRow): void {
  db.prepare(`INSERT INTO context_proposals (${COLUMNS}) VALUES (${VALUES})`).run(ContextProposalRowSchema.parse(proposal))
}
