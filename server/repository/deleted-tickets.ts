import { DeletedTicketSchema, type DeletedTicket, type RemovedTicket } from '../../shared/schemas/deleted-ticket.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * All SQL for `deleted_card_tickets` (migration 0022, 5L-B) — the tickets whose card he destroyed for good.
 *
 * Written by one caller, `deleteCardPermanently`, inside its own transaction: the row that said "he deleted this" and
 * the record that replaces it change hands together, or neither does.
 */

const COLUMNS = 'account_id, kind, mt5_ticket, card_id, deleted_at'

/**
 * **Keep the ticket of the deleted card about to be destroyed.** Nothing for a card that holds no ticket, and nothing
 * for a card that is not deleted — the destroy itself refuses that one. A ticket destroyed a second time, after his own
 * tick wrote it again, replaces its row.
 */
export function keepTicketOfDestroyedCard(db: Db, cardId: string): void {
  db.prepare(
    `INSERT INTO deleted_card_tickets (${COLUMNS})
     SELECT account_id, kind, mt5_ticket, id, deleted_at FROM cards WHERE id = ? AND mt5_ticket IS NOT NULL AND ${visible('deleted')}
     ON CONFLICT (account_id, kind, mt5_ticket) DO UPDATE SET card_id = excluded.card_id, deleted_at = excluded.deleted_at`,
  ).run(cardId)
}

/** The account's destroyed tickets, as a sync reads them beside its deleted cards. */
export function listDestroyedTickets(db: Db, accountId: string): RemovedTicket[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM deleted_card_tickets WHERE account_id = ? ORDER BY kind, mt5_ticket`).all(accountId)
  return rows.map((row) => DeletedTicketSchema.parse(row)).map((row) => ({ id: row.card_id, kind: row.kind, mt5_ticket: row.mt5_ticket, deleted_at: row.deleted_at, destroyed: true }))
}

/** Every row, for a backup — ordered by its key so two backups of one journal are byte-equal. */
export function listAllDeletedTickets(db: Db): DeletedTicket[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM deleted_card_tickets ORDER BY account_id, kind, mt5_ticket`).all()
  return rows.map((row) => DeletedTicketSchema.parse(row))
}

/** A row put back as it was, by a restore. Plain: the file was validated first, so a clash is a refusal, not a skip. */
export function putBackDeletedTicket(db: Db, row: DeletedTicket): void {
  db.prepare(`INSERT INTO deleted_card_tickets (${COLUMNS}) VALUES (@account_id, @kind, @mt5_ticket, @card_id, @deleted_at)`).run(DeletedTicketSchema.parse(row))
}
