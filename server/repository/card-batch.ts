import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { COLUMNS } from './card-columns.ts'
import { createCard } from './cards.ts'
import { visible } from './card-visibility.ts'

/**
 * **Several cards written as one** (day 23A-2) — the day sync's apply.
 *
 * Every card goes through `createCard`, so the ticket index (D-235), the link rule (D-091) and the row's own
 * CHECKs refuse exactly what they refuse for a card saved from the form. What this adds is that the cards are
 * ALL written or NONE is: one confirm in the preview is one transaction (HAMRAH_DAY_SYNC_SPEC §2), so a refusal
 * on the third card leaves no first two behind for him to find and undo by hand.
 *
 * Order is the caller's and it matters: a `#trade` recorded from a `#plan` of the same sync is written after it,
 * because its link must point at a row that exists.
 */
export function createCardsTogether(db: Db, cards: readonly Card[]): Card[] {
  const write = db.transaction((rows: readonly Card[]) => rows.map((row) => createCard(db, row)))
  return write(cards)
}

/**
 * **Every live card in the account that holds a MetaTrader ticket, of any kind** — what the day sync counts as
 * already synced, and the plans a deal may be recorded from. Live only, as `idx_cards_ticket` is (D-229): a
 * deleted card's ticket is free, so its deal is proposed again. Names no kind; the engine asks the registry.
 */
export function listTicketedCards(db: Db, accountId: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND mt5_ticket IS NOT NULL AND ${visible('live')}`)
    .all(accountId)
  return rows.map((row) => CardSchema.parse(row))
}
