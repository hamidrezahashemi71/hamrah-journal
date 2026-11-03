import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { refuseOwnerOnTwinAccount } from './mechanical-refusals.ts'
import { cardOfRow, COLUMNS, ORDER } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **"Delete all" for one account's day** (UX-1 item 2, D-363) — what it would mark and cost, and the mark itself, in one
 * transaction. The mark is `deleteCard`'s (`deleted-cards.ts`, D-218): rows, images and files all stay, each card is
 * restorable alone, and the client's fifteen-second window destroys them at zero exactly as it does a single delete.
 * Its own file, beside `deleted-cards.ts` rather than in it, for the length ceiling (`shared/file-length.test.ts`).
 */

/** What "delete all" for a day would mark, and what it would cost elsewhere once the window destroys them (rule 6). */
export interface DayDeletionCounts {
  /** The day's live cards, in the day's order — the confirmation sends them back, so nothing uncounted is marked. */
  ids: string[]
  images: number
  /**
   * Cards **outside** this day's live set, in any state, linked to one of them — a trade recorded from one of its plans,
   * a result settling one of its trades, a plan drawn from one of its analyses (0030). None is deleted; each loses that link for good when the window runs out
   * (`ON DELETE SET NULL`, write-once columns) — `data-integrity-reviewer`, UX-1.
   */
  linked_elsewhere: number
  /**
   * **#live cards filed on another day, of a trade of this one** (LIVE-1, 0057), in any state — an overnight position he
   * annotated the next morning. Not marked; destroyed with their trade by CASCADE when the window runs out (rule 6).
   */
  live_elsewhere: number
}

export function countDayDeletion(db: Db, accountId: string, day: string): DayDeletionCounts {
  const rows = db
    .prepare(`SELECT id FROM cards WHERE account_id = ? AND day = ? AND ${visible('live')} ${ORDER}`)
    .all(accountId, day) as { id: string }[]
  const { images } = db
    .prepare(
      `SELECT COUNT(*) AS images FROM card_images
        WHERE card_id IN (SELECT id FROM cards WHERE account_id = @accountId AND day = @day AND ${visible('live')})`,
    )
    .get({ accountId, day }) as { images: number }
  const { linked } = db
    .prepare(
      `SELECT COUNT(*) AS linked FROM cards o
        WHERE (o.from_plan_card_id IN (SELECT id FROM cards WHERE account_id = @accountId AND day = @day AND ${visible('live')})
            OR o.settles_card_id IN (SELECT id FROM cards WHERE account_id = @accountId AND day = @day AND ${visible('live')})
            OR o.analysis_card_id IN (SELECT id FROM cards WHERE account_id = @accountId AND day = @day AND ${visible('live')}))
          AND NOT (o.account_id = @accountId AND o.day = @day AND ${visible('live', 'o')})`,
    )
    .get({ accountId, day }) as { linked: number }
  const moments = liveElsewhere(db, accountId, day)
  return { ids: rows.map((row) => row.id), images: images + moments.images, linked_elsewhere: linked, live_elsewhere: moments.cards }
}

/**
 * The #live cards of the day's trades that are not themselves among the day's cards — every state (`live_elsewhere`) —
 * and their images, which their trade's destruction removes with them (rule 6; `data-integrity-reviewer`'s M2).
 */
function liveElsewhere(db: Db, accountId: string, day: string): { cards: number; images: number } {
  return db
    .prepare(
      `WITH elsewhere AS (
         SELECT o.id FROM cards o
          WHERE o.live_of_card_id IN (SELECT id FROM cards WHERE account_id = @accountId AND day = @day AND ${visible('live')})
            AND NOT (o.account_id = @accountId AND o.day = @day AND ${visible('live', 'o')}))
       SELECT COUNT(*) AS cards, (SELECT COUNT(*) FROM card_images WHERE card_id IN (SELECT id FROM elsewhere)) AS images FROM elsewhere`,
    )
    .get({ accountId, day }) as { cards: number; images: number }
}

/**
 * **Mark every live card of one account's day deleted, in one transaction** (UX-1 item 2, D-363). The same mark as
 * `deleteCard` — the rows, their images and their files all stay, and each card is restorable alone — and never a card
 * of another day or another account: the account and the day are both in the `WHERE`.
 *
 * **Only what he was shown.** `expectedIds` are the cards his confirmation counted (`countDayDeletion`); if the day's
 * live cards are not exactly those — one was written or deleted since — nothing is marked and the answer is the day as
 * it now is, for the confirmation to state again (`data-integrity-reviewer`, UX-1: rule 6's counts must be true).
 */
export function deleteDayCards(
  db: Db,
  accountId: string,
  day: string,
  expectedIds: readonly string[],
  deletedAt: string,
): { marked: Card[] } | { changed: DayDeletionCounts } {
  refuseOwnerOnTwinAccount(db, accountId) // a mechanical day is the player's record (SIM-4)
  const mark = db.transaction((): { marked: Card[] } | { changed: DayDeletionCounts } => {
    const rows: unknown[] = db
      .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day = ? AND ${visible('live')} ${ORDER}`)
      .all(accountId, day)
    const cards = rows.map((row) => cardOfRow(row))
    const expected = new Set(expectedIds)
    if (cards.length !== expected.size || cards.some((card) => !expected.has(card.id))) {
      return { changed: countDayDeletion(db, accountId, day) }
    }
    const info = db
      .prepare(`UPDATE cards SET deleted_at = ? WHERE account_id = ? AND day = ? AND ${visible('live')}`)
      .run(deletedAt, accountId, day)
    if (info.changes !== cards.length) throw new Error(`marked ${String(info.changes)} cards, read ${String(cards.length)}`)
    return { marked: cards.map((card) => ({ ...card, deleted_at: deletedAt })) }
  })
  return mark()
}
