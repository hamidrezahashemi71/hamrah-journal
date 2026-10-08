import { getCardKind } from '../../shared/card-kinds/index.ts'
import { planLinkRefusal, settlesLinkRefusal } from '../../shared/card-kinds/link.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import { TicketSchema, type Ticket } from '../../shared/schemas/primitives.ts'
import type { LinkTargets } from './cards.ts'
import type { Db } from '../db/connection.ts'
import { COLUMNS } from './card-columns.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { getCardInAnyState } from './deleted-cards.ts'
import { WriteRefused } from './refusals.ts'

/**
 * **The rules a card write must pass that a CHECK constraint cannot express**, and the types that carry
 * their refusals up to the HTTP boundary.
 *
 * Lifted out of `cards.ts` on day 18, when the ticket rule took that file past its ratchet ceiling — and
 * a file-length ratchet is never paid for by deleting the reasoning around the code (owner's ruling). The
 * seam is real rather than convenient: everything here answers *may this row exist?* by looking at
 * **other rows**, which is exactly what a `CHECK` cannot do and why these live in the repository rather
 * than in the schema.
 */

/** A link a card may not have — to the wrong kind, to another account, or to nothing (D-091). */
export class CardLinkRefused extends WriteRefused {
  override name = 'CardLinkRefused'
}

/**
 * **One MetaTrader object is already on a live card of this kind** (day 18, D-235).
 *
 * The *guarantee* is `idx_cards_ticket`, the partial unique index migration 0008 added. This type exists
 * so the refusal reaches him as a sentence naming the ticket and the kind, rather than as
 * `UNIQUE constraint failed: cards.account_id, cards.kind, cards.mt5_ticket` —
 * `PHASE2_MT5_FILL_SPEC.md` §7 asks for exactly that.
 */
export class CardTicketTaken extends WriteRefused {
  override name = 'CardTicketTaken'
}

/**
 * The live card of `kind` in `accountId` already holding `ticket`, or null.
 *
 * **Live only**, because that is what the index keys on: a deleted card's ticket is free (D-229), and a
 * refusal pointing at a card he cannot see is worse than no refusal at all.
 */
export function cardHoldingTicket(db: Db, accountId: string, kind: string, ticket: string): Card | null {
  const row: unknown = db
    .prepare(
      `SELECT ${COLUMNS} FROM cards
        WHERE account_id = ? AND kind = ? AND mt5_ticket = ? AND ${visible('live')}`,
    )
    .get(accountId, kind, ticket)
  return row === undefined ? null : CardSchema.parse(row)
}

/**
 * **Every ticket live cards of one kind already hold in one account** (day 21).
 *
 * The same question `cardHoldingTicket` answers, asked in advance and for a list: the `#trade` fill shows
 * one row per deal in the terminal's history, and each has to say whether it has already been recorded.
 * Asking per row would be one query per deal to answer a question one query answers.
 *
 * **Live only, for the same reason and with the same consequence** — it must permit exactly what
 * `idx_cards_ticket` permits (D-258). A deleted card's ticket is free, so a deal it came from must be
 * offered again, not greyed out against a card he cannot see.
 *
 * It returns tickets rather than cards because that is all the caller compares. The refusal that
 * *names* the card is `cardHoldingTicket`'s, on the write that follows.
 */
export function ticketsHeldBy(db: Db, accountId: string, kind: string): Ticket[] {
  const rows = db
    .prepare(
      `SELECT mt5_ticket FROM cards
        WHERE account_id = ? AND kind = ? AND mt5_ticket IS NOT NULL AND ${visible('live')}`,
    )
    .all(accountId, kind)
  return rows.map((row) => TicketSchema.parse((row as { mt5_ticket: unknown }).mt5_ticket))
}

/**
 * **The double fill, refused in words before the index refuses it in SQL** (D-235).
 *
 * Pressing the fill twice on one order would otherwise write two `#plan` cards about one position, and
 * nothing in the app would ever say so. The index is what makes that impossible; this is what makes the
 * refusal readable. Both exist on purpose — `migrate-ticket.integration.test.ts` proves the index still
 * refuses it with this check absent, because a rule that lives only in a function is a property of
 * whoever calls it (D-087), and `restoreNewestBackup` calls `createCard` directly.
 *
 * Uniqueness is per **(account, kind, ticket)**: a `#plan` and the `#trade` recorded from it may both
 * hold one `POSITION:` ticket, because three kinds about one position are three records of one thing,
 * not three counts of it.
 */
export function assertTicketFree(db: Db, row: Card): void {
  if (row.mt5_ticket === null) return

  /**
   * **A row that is already deleted is not in the index, so it is not this rule's business** — and
   * getting that wrong is how a check like this breaks a restore.
   *
   * A backup holds every card, deleted ones included (`listAllCards`), and `restoreStoredBackup`
   * re-inserts them all through `createCard` in one transaction. A legal journal — a plan he deleted,
   * and a second plan filled from the same order afterwards (D-229 permits exactly this) — arrives here
   * as two inserts carrying one ticket. Without this line the deleted one is refused, the transaction
   * rolls back, and **the backup cannot restore itself**, which is the worst failure a backup has
   * (D-074). Found by writing the restore case; it was not caught by anything else.
   *
   * The rule is simply that this check must permit exactly what the index permits, and the index is
   * `WHERE mt5_ticket IS NOT NULL AND deleted_at IS NULL`.
   */
  if (row.deleted_at !== null) return

  const held = cardHoldingTicket(db, row.account_id, row.kind, row.mt5_ticket)
  if (held === null || held.id === row.id) return

  throw new CardTicketTaken(
    `${row.mt5_ticket} is already on a ${getCardKind(row.kind).hashtag} in this account`,
  )
}

/**
 * **D-091, enforced where every write passes** — the route, a restore, and whatever calls this next.
 *
 * A CHECK cannot look at the row a foreign key points to, so the kind and the account of the linked
 * card are checked here, against the rule in `shared/card-kinds/link.ts`. In the repository rather
 * than the route for D-087's reason: a guarantee that lives in the caller is a property of who calls,
 * and `restoreNewestBackup` calls `createCard` directly.
 *
 * Only on create. Both links are write-once — `from_plan_card_id` and `settles_card_id` are outside the
 * UPDATE's SET clause — so there is no second path to check.
 */
export function assertLinkAllowed(db: Db, row: Card, links: LinkTargets): void {
  const find = links === 'live' ? getCard : getCardInAnyState
  // Both link columns, each by its own rule: a trade's plan (D-091) and, since 0014, a result's trade.
  const refusal =
    (row.from_plan_card_id === null ? null : planLinkRefusal(row, find(db, row.from_plan_card_id))) ??
    (row.settles_card_id === null ? null : settlesLinkRefusal(row, find(db, row.settles_card_id)))
  if (refusal !== null) throw new CardLinkRefused(refusal)
}

/** A card he may not edit: its kind is written by a sync only (23B-4). */
export class CardNotEditable extends WriteRefused {
  override name = 'CardNotEditable'
}

/**
 * **A card of a kind only a sync writes is never edited** (owner's ruling, day 23B-4: the `#balance` kind has no form
 * and no edit). It is the broker's fact — a deposit's amount, ticket and stamp — so a patch could only make it disagree
 * with MetaTrader. Delete and restore are unaffected. Passed the card `updateCard` read, and handed it back.
 */
export function refuseSyncOnlyEdit(card: Card | null): Card | null {
  if (card !== null && getCardKind(card.kind).entry === 'sync-only') {
    throw new CardNotEditable(`a ${getCardKind(card.kind).hashtag} card is written by a sync only, and is not edited`)
  }
  return card
}
