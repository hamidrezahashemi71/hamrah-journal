import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'
import { deleteMediaFiles } from '../media/storage.ts'
import { cardOfRow, COLUMNS, ORDER } from './card-columns.ts'
import { cardHoldingTicket, CardTicketTaken } from './card-refusals.ts'
import { visible } from './card-visibility.ts'
import { keepTicketOfDestroyedCard } from './deleted-tickets.ts'

/**
 * **Deleting a card, and taking it back** (14e, D-218).
 *
 * On 2026-09-16 he deleted a `#plan` by mistake, read every word of the confirmation first, and nothing could bring it
 * back. The dialog was not the defect; the irreversibility was. So a delete is now a mark:
 *
 * - **the row stays**, so `card_images ON DELETE CASCADE` never fires — the image rows survive, and so do **the files
 *   on disk**, which the old delete unlinked after its transaction;
 * - `from_plan_card_id ON DELETE SET NULL` never fires either. Deleting a plan used to cut the link from the trade
 *   recorded from it, silently, and restoring the plan could not have put it back — the column is write-once and
 *   absent from the UPDATE. Nobody had filed that; it is fixed here by construction, not by design at the time.
 *
 * **The cascade came back in 14g, for one caller** (D-224): `deleteCardPermanently`, reachable only for a card already
 * deleted — the two steps are the friction. Nothing is purged in bulk. When a purge is built it removes only what is
 * older than the oldest kept backup, so nothing is destroyed that no backup holds (D-219).
 */

/**
 * Mark a live card deleted. Returns how many images it carries — the number its confirmation stated, all of which
 * are still there — or null when there is no such live card, which makes deleting twice a 404 rather than a
 * silent re-stamp of the instant.
 */
export function deleteCard(db: Db, id: string, deletedAt: string): number | null {
  refuseOwnerOnTwinCard(db, id, 'owner') // the bin is his press: never on a mechanical card (SIM-4)
  const mark = db.transaction((cardId: string) => {
    const info = db
      .prepare(`UPDATE cards SET deleted_at = ? WHERE id = ? AND ${visible('live')}`)
      .run(deletedAt, cardId)
    if (info.changes === 0) return null

    const row = db.prepare('SELECT COUNT(*) AS images FROM card_images WHERE card_id = ?').get(cardId) as {
      images: number
    }
    return row.images
  })
  return mark(id)
}

/**
 * Put a deleted card back exactly as it was — same day, same position, same link, same images. Null when there is no
 * such deleted card. `updated_at` is left alone: restoring is not an edit, and the card's history should not say one
 * happened.
 *
 * **But its «سنجاق»** (0087, D-1117): the row's place is cleared in the same UPDATE, because a card in the bin holds none and
 * another may stand there since — un-deleted with it, the row would meet `idx_cards_day_tack` as a raw UNIQUE error. Whether it
 * takes a place back is a rule, so it is the caller's, in this one's transaction: `restoreFromBin` (`server/http/day-tack.ts`).
 */
export function restoreCard(db: Db, id: string): Card | null {
  refuseOwnerOnTwinCard(db, id, 'owner')
  /**
   * **D-229's consequence, and it lands with the fill because until now there was nothing to collide
   * on.** A deleted card keeps its ticket in the row but not in the index, so the ticket is free — and
   * the fill may since have put it on a live card of the same kind. Restoring this one anyway would put
   * one execution on two live cards, which is the double-count `idx_cards_ticket` exists to prevent.
   *
   * **The index would refuse the UPDATE in any case.** This check exists so the refusal is a sentence
   * naming the live card, not a constraint error — `PHASE2_MT5_FILL_SPEC.md` §7.1.
   *
   * In a transaction, like `deleteCard`: the read and the write must not race, or two restores of two
   * deleted cards on one ticket could both pass their check and the second would fail at the index with
   * the very message this exists to avoid.
   */
  const restore = db.transaction((cardId: string): Card | null => {
    const card = getCardInAnyState(db, cardId)
    if (card !== null && card.mt5_ticket !== null) {
      const held = cardHoldingTicket(db, card.account_id, card.kind, card.mt5_ticket)
      if (held !== null) {
        throw new CardTicketTaken(
          `${card.mt5_ticket} is now on another ${getCardKind(card.kind).hashtag} in this account`,
        )
      }
    }

    const info = db.prepare(`UPDATE cards SET deleted_at = NULL, day_tack = NULL WHERE id = ? AND ${visible('deleted')}`).run(cardId)
    if (info.changes === 0) return null
    return getCardInAnyState(db, cardId)
  })

  return restore(id)
}

/**
 * **The one statement in this project that destroys a card** (14g, D-224). The row goes; `card_images ON DELETE
 * CASCADE` takes its image rows; `from_plan_card_id ON DELETE SET NULL` cuts every trade recorded from it, for good.
 * Its ticket, if it holds one, is kept in `deleted_card_tickets` in the same transaction, so no sync writes the card
 * back (0022). Then the files go. Null when there is no such **deleted** card — `visible('deleted')` is in the DELETE itself, so a
 * live card cannot be destroyed in one step whoever calls this.
 *
 * ## Read the paths, delete the rows, then unlink the files — in that order
 *
 * The paths are read inside the transaction, because afterwards the cascade has taken the rows that name them. The
 * unlink waits until the transaction has committed:
 *
 * - **unlink fails after the rows are gone** → unreferenced files. Wasted disk, nothing broken, sweepable.
 * - **files gone first, then the delete fails** → rows pointing at files that are not there. `writeBackup` copies
 *   every referenced file *without* `force: false`, on purpose — so every backup after that would throw, the
 *   automatic one included, while the journal looked fine.
 *
 * One order costs disk; the other breaks backups. `permanent-delete.integration.test.ts` makes the delete fail and
 * takes a backup, rather than trusting this paragraph.
 *
 * **A file that will not go is logged, not thrown** (`data-integrity-reviewer`, 14g). By then the card is destroyed —
 * what he asked for happened — and a 500 would tell him it had not, while a retry could only 404. Each file is tried
 * on its own, so one held open by Explorer (EBUSY) does not keep the rest on disk; what is left is the harmless kind.
 */
export function deleteCardPermanently(
  db: Db,
  mediaRoot: string,
  id: string,
  log: (message: string) => void = (message) => { console.error(message) },
): { images: number } | null {
  refuseOwnerOnTwinCard(db, id, 'owner')
  const remove = db.transaction((cardId: string) => {
    // Its own images and its #live cards' — the 0057 CASCADE takes those rows with it, so their files go too (rule 5).
    const paths = [
      ...(db.prepare('SELECT file_path, thumb_path FROM card_images WHERE card_id = ?').all(cardId) as { file_path: string; thumb_path: string | null }[]),
      ...liveImagePaths(db, cardId),
    ]

    // Before the row goes: its ticket is what tells a sync he removed this card (0022, 5L-B).
    keepTicketOfDestroyedCard(db, cardId)
    const info = db.prepare(`DELETE FROM cards WHERE id = ? AND ${visible('deleted')}`).run(cardId)
    return info.changes === 0 ? null : paths
  })

  const paths = remove(id)
  if (paths === null) return null

  for (const file of paths.flatMap((row) => [row.file_path, row.thumb_path])) {
    try {
      deleteMediaFiles(mediaRoot, [file])
    } catch (cause: unknown) {
      log(`card ${id} destroyed; its file ${String(file)} is still on disk: ${cause instanceof Error ? cause.message : String(cause)}`)
    }
  }
  return { images: paths.length }
}

/**
 * **The image files of a trade's #live cards, in every state** (LIVE-1, 0057) — a #live is a moment of its trade and
 * goes with it by CASCADE whether it was live, in the bin, or hidden with its trade, so its files are read before the
 * row goes and unlinked after, as the trade's own are. Unfiltered on purpose (`cards-visibility.test.ts`).
 */
function liveImagePaths(db: Db, tradeId: string): { file_path: string; thumb_path: string | null }[] {
  return db
    .prepare('SELECT file_path, thumb_path FROM card_images WHERE card_id IN (SELECT id FROM cards WHERE live_of_card_id = ?)')
    .all(tradeId) as { file_path: string; thumb_path: string | null }[]
}

/** **How many of their images go with them** — the dialog's image count is the files the delete removes (rule 6; M2). */
export function countLiveImages(db: Db, tradeId: string): number {
  return liveImagePaths(db, tradeId).length
}

/** **How many #live cards destroying this trade destroys with it** — every state, as above; the dialog says so (rule 6). */
export function countLiveMoments(db: Db, tradeId: string): number {
  const row = db.prepare('SELECT COUNT(*) AS moments FROM cards WHERE live_of_card_id = ?').get(tradeId) as { moments: number }
  return row.moments
}

/** The cards recorded from this one, or drawn from it — each loses its link, for good, if this card is destroyed. */
export interface LinkedCardCounts {
  live: number
  /** Deleted, but restorable — and a restore would bring it back without the link. */
  deleted: number
}

/**
 * Counted in both states, in one statement with a predicate per mention, so the visibility guard sees each choice.
 * Not by kind: which kind points at this one is the registry's answer (`linkedFrom`), and the dialog asks it.
 *
 * **Both columns that point at a card as where another came from** (0030, PLAN-1; `data-integrity-reviewer`): a trade's
 * plan, and a plan's analysis. Destroying an analysis clears `analysis_card_id` on every plan drawn from it
 * (`ON DELETE SET NULL`), and a dialog that counted the first column alone said 0 while two plans lost a link — rule 6.
 * One card is pointed at through one of the two: a plan by trades, an analysis by plans.
 */
export function countLinkedCards(db: Db, id: string): LinkedCardCounts {
  return db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM cards WHERE (from_plan_card_id = @id OR analysis_card_id = @id) AND ${visible('live')})    AS live,
              (SELECT COUNT(*) FROM cards WHERE (from_plan_card_id = @id OR analysis_card_id = @id) AND ${visible('deleted')}) AS deleted`,
    )
    .get({ id }) as LinkedCardCounts
}

/**
 * **The cards that settle this one** — the results of a trade (`settles_card_id`, 0014; day 23B-1d). Each keeps its
 * money and loses its link for good: `ON DELETE SET NULL`, and the column is write-once. Counted in both states, as
 * above, so the dialog states the true number (rule 6, D-334). Which kind settles which is the registry's answer.
 */
export function countSettlingCards(db: Db, id: string): LinkedCardCounts {
  return db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM cards WHERE settles_card_id = @id AND ${visible('live')})    AS live,
              (SELECT COUNT(*) FROM cards WHERE settles_card_id = @id AND ${visible('deleted')}) AS deleted`,
    )
    .get({ id }) as LinkedCardCounts
}

/** How many cards he has deleted and not destroyed — the backup panel's readout (14g §6). */
export function countDeletedCards(db: Db): number {
  const row = db.prepare(`SELECT COUNT(*) AS deleted FROM cards WHERE ${visible('deleted')}`).get() as { deleted: number }
  return row.deleted
}

/** A day's deleted cards, in the day's own order, so each is shown where it stood. */
export function listDeletedCardsByDay(db: Db, accountId: string, day: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day = ? AND ${visible('deleted')} ${ORDER}`)
    .all(accountId, day)
  return rows.map((row) => cardOfRow(row))
}

/**
 * One card, deleted or not. **Not for anything a page shows** — `getCard` is. Its callers are the two that need a
 * row regardless of state: `restoreCard` returning what it restored, and a restore's link check, where a live trade
 * pointing at a deleted plan is the very link the soft delete exists to keep.
 */
export function getCardInAnyState(db: Db, id: string): Card | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM cards WHERE id = ?`).get(id)
  return row === undefined ? null : cardOfRow(row)
}
