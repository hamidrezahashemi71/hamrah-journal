import { namedAfterClose, type PlayBook, type PlayCard, type PlayChange, type PlayExit } from '../../shared/plays/named-at.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **The account's trades whose play was named after they closed** (D-1187) — the one read every reader of the mark goes
 * through: «آمار», the challenge and the analytics CSV (`account-reads.ts`), `trades.csv` and `day.md` (`day-export.ts`).
 * The rule is `shared/plays/named-at.ts`'s; nothing is stored, and the day review's frozen facts never hold it.
 */
export const listNamedAfterClose = (db: Db, accountId: string): ReadonlySet<string> => namedAfterClose(readPlayBook(db, accountId))

/**
 * What the rule reads: the live cards with the play they name now, the live cards that settle a trade (binning a result
 * opens the trade again, as everywhere), and every play each card was given — its history in any state. No kind is named: a
 * trade here is a card another card settles. The bulk change's preview asks the rule of the same book as it would be (D-1189).
 */
export function readPlayBook(db: Db, accountId: string): PlayBook {
  const cards = db
    .prepare<[string], PlayCard>(`SELECT id, setup_id, from_plan_card_id, mt5_ticket, pyramid_id FROM cards WHERE account_id = ? AND ${visible('live')}`)
    .all(accountId)
  const exits = db
    .prepare<[string], PlayExit>(`SELECT settles_card_id, occurred_at FROM cards WHERE account_id = ? AND settles_card_id IS NOT NULL AND ${visible('live')}`)
    .all(accountId)
  return { cards, exits, histories: playHistories(db, accountId) }
}

/** Every play each card of the account was given, in the order written — the bin's cards too: a binned plan still said it. */
function playHistories(db: Db, accountId: string): ReadonlyMap<string, readonly PlayChange[]> {
  const rows = db
    .prepare<[string], PlayChange & { readonly card_id: string }>(
      `SELECT revision.card_id, revision.at, json_extract(change.value, '$.to') AS "to"
         FROM card_revisions AS revision
         JOIN cards AS card ON card.id = revision.card_id
         JOIN json_each(revision.changes) AS change
        WHERE card.account_id = ? AND json_extract(change.value, '$.field') = 'setup_id'
        ORDER BY revision.card_id, revision.seq`,
    )
    .all(accountId)
  const histories = new Map<string, PlayChange[]>()
  for (const { card_id, at, to } of rows) histories.set(card_id, [...(histories.get(card_id) ?? []), { at, to }])
  return histories
}
