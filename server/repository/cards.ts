import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { CardSchema, type Card, type UpdateCardInput } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { deleteMediaFiles } from '../media/storage.ts'

/**
 * All SQL for `cards`. See the note in accounts.ts for why rows are parsed on the way out and
 * why ids and timestamps are arguments rather than ambient.
 *
 * Note what this file does NOT do: it never branches on `kind`, and it never names one. A card is
 * a row here; what a kind *means* is the registry's business (ARCHITECTURE.md §3), which is why a
 * fifth kind needs no change in this file. The one query that has to know which kinds move the
 * balance reads `affectsBalance` off the registry — see `BALANCE_KIND_IDS` below. Until day 9 it
 * spelled the kind out in SQL and this paragraph was not true; a guard test now keeps it true.
 */

/**
 * Every column of `cards`, in DDL order. One list, used by every read and by the INSERT, so a
 * column added in a migration is added here once and the row schema (D-019) proves the two agree.
 */
const COLUMN_NAMES = [
  'id',
  'account_id',
  'day',
  'kind',
  'occurred_at',
  'timeframe',
  'body',
  'profit_minor',
  'loss_minor',
  'symbol',
  'direction',
  'entry_price_scaled',
  'stop_price_scaled',
  'target_price_scaled',
  'volume_lots_hundredths',
  'risk_input_mode',
  'risk_pct_bp',
  'balance_at_plan_minor',
  'plan_source',
  'from_plan_card_id',
  'sort_index',
  'created_at',
  'updated_at',
] as const

const COLUMNS = COLUMN_NAMES.join(', ')

/**
 * `@id, @account_id, …` — the named parameters of the INSERT, built from the same list.
 *
 * Derived rather than written out beside it: the two lists have to agree in order *and* in
 * membership, and the failure when they do not is a value silently landing in the wrong column.
 * The DDL was rebuilt once already today; this is the list that would have to be edited twice.
 */
const COLUMN_PLACEHOLDERS = COLUMN_NAMES.map((column) => `@${column}`).join(', ')

/**
 * What an UPDATE may write.
 *
 * Four columns are excluded, and `balance_at_plan_minor` is the one worth explaining. It is the
 * derived balance frozen at the moment the card was created (Part 3 §14), and "written once" was
 * previously guaranteed only by `UpdateCardInputSchema` omitting it at the HTTP boundary —
 * `data-integrity-reviewer` pointed out that a future caller building a patch by hand would not be
 * stopped by anything down here. Leaving it out of the SET makes the guarantee a property of the
 * data layer instead of a property of who calls it.
 *
 * `kind` stays in because the DDL allows it; nothing in the app offers it.
 */
const NEVER_UPDATED = ['id', 'account_id', 'created_at', 'balance_at_plan_minor']

const UPDATE_ASSIGNMENTS = COLUMN_NAMES.filter((column) => !NEVER_UPDATED.includes(column))
  .map((column) => `${column} = @${column}`)
  .join(', ')

/**
 * Deterministic order for everything user-facing: the instant, then position within the day,
 * then the id. Without both tiebreakers two cards at the same instant swap places between
 * queries and the running balance column reorders itself between renders (SPEC.md §4).
 *
 * `unixepoch(..., 'subsec')` rather than the raw column: `occurred_at` carries a UTC offset and
 * is user-editable, so sorting the strings would order two differently-offset cards by their
 * wall clocks instead of by when they actually happened. This produces exactly the same number
 * as `Date.parse` / 1000, which is what `compareCards` uses — the two must not disagree.
 */
const ORDER = "ORDER BY unixepoch(occurred_at, 'subsec'), sort_index, id"

export interface DayCardCount {
  day: string
  count: number
}

export function createCard(db: Db, card: Card): Card {
  const row = CardSchema.parse(card)
  db.prepare(`INSERT INTO cards (${COLUMNS}) VALUES (${COLUMN_PLACEHOLDERS})`).run(row)
  return row
}

export function getCard(db: Db, id: string): Card | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM cards WHERE id = ?`).get(id)
  return row === undefined ? null : CardSchema.parse(row)
}

export function listCardsByDay(db: Db, accountId: string, day: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day = ? ${ORDER}`)
    .all(accountId, day)
  return rows.map((row) => CardSchema.parse(row))
}

/** `month` is 'YYYY-MM'. Months are derived from `day`, never stored (SPEC.md §3). */
export function listCardsByMonth(db: Db, accountId: string, month: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day LIKE ? ${ORDER}`)
    .all(accountId, `${month}-%`)
  return rows.map((row) => CardSchema.parse(row))
}

/** The counts the month page puts on each day tab. */
export function countCardsByDayInMonth(db: Db, accountId: string, month: string): DayCardCount[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT day, COUNT(*) AS count
         FROM cards
        WHERE account_id = ? AND day LIKE ?
        GROUP BY day
        ORDER BY day`,
    )
    .all(accountId, `${month}-%`)
  return rows as DayCardCount[]
}

/**
 * The kinds the balance is derived from, **read off the registry** rather than named here.
 *
 * `affectsBalance` already says this — "only RESULT, today; the balance is derived from exactly
 * these cards" — so a query that spelled `kind = 'RESULT'` was restating a fact the registry
 * owns, on the balance path, where being wrong is silent. A fifth kind that moves the balance now
 * needs no change in this file, which is what ARCHITECTURE.md §3 promises and what SPEC.md §9's
 * second completion criterion measures.
 *
 * Hoisted to module load: the registry is fixed by then, and rebuilding the placeholder string per
 * call would repeat the work on every month page and every day page.
 */
const BALANCE_KIND_IDS = CARD_KIND_LIST.filter((kind) => kind.affectsBalance).map((kind) => kind.id)

/**
 * `?, ?, …` — one slot per balance-affecting kind, bound as parameters rather than interpolated.
 *
 * **Empty is a legal query, not a crash.** SQLite is one of the few engines that accepts `IN ()`,
 * and evaluates it to false — so a registry in which nothing affects the balance returns no rows
 * and the balance is just the opening figure. That is the right answer and it is not obvious, so
 * an integration test pins it.
 */
const BALANCE_KIND_SLOTS = BALANCE_KIND_IDS.map(() => '?').join(', ')

/**
 * The cards an account's balance is derived from, in the order SPEC.md §4 requires.
 *
 * Named for what it does, not for the kind that does it today: `listResultCards` baked the answer
 * into the API surface, so every caller restated it too. The arithmetic is not here — it belongs
 * to the pure `server/domain/balance.ts` (day 3).
 */
export function listBalanceAffectingCards(db: Db, accountId: string): Card[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND kind IN (${BALANCE_KIND_SLOTS}) ${ORDER}`,
    )
    .all(accountId, ...BALANCE_KIND_IDS)
  return rows.map((row) => CardSchema.parse(row))
}

/**
 * Every card in the journal, for a backup.
 *
 * Ordered by `account_id, day, sort_index, id` rather than by the instant: this is not a reading
 * order, it is a serialisation order, and it has to be **stable across machines and clocks**. The
 * user-facing `ORDER` above sorts by `unixepoch(occurred_at)`, which is right for a page and
 * wrong here — two cards at the same instant could swap between two runs of the same backup, and
 * a diff of two backup files would then show changes that are not changes.
 */
export function listAllCards(db: Db): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards ORDER BY account_id, day, sort_index, id`)
    .all()
  return rows.map((row) => CardSchema.parse(row))
}

/**
 * The highest `sort_index` currently in that day, or null if the day is empty.
 * The "+1" is the domain's business, not this layer's.
 */
export function getMaxSortIndex(db: Db, accountId: string, day: string): number | null {
  const row = db
    .prepare('SELECT MAX(sort_index) AS max_sort_index FROM cards WHERE account_id = ? AND day = ?')
    .get(accountId, day) as { max_sort_index: number | null }
  return row.max_sort_index
}

/**
 * What may be written to an existing card.
 *
 * `sort_index` is absent from the client-facing `UpdateCardInput` on purpose — it is the
 * server's to assign — but the http layer does set it when a card moves to another day, so it
 * is allowed here.
 */
export type CardUpdate = UpdateCardInput & { sort_index?: number }

/** Read, merge, validate the whole row, then write — see updateAccount. */
export function updateCard(
  db: Db,
  id: string,
  patch: CardUpdate,
  updatedAt: string,
): Card | null {
  const current = getCard(db, id)
  if (current === null) return null

  const next = CardSchema.parse({ ...current, ...patch, updated_at: updatedAt })

  db.prepare(`UPDATE cards SET ${UPDATE_ASSIGNMENTS} WHERE id = @id`).run(next)

  return next
}

/**
 * Delete a card, its image rows (by cascade) and its image files. Rows first, then files.
 * Returns how many images went with it, or null if there was no such card.
 */
export function deleteCard(db: Db, mediaRoot: string, id: string): number | null {
  const remove = db.transaction((cardId: string) => {
    const paths = db
      .prepare('SELECT file_path, thumb_path FROM card_images WHERE card_id = ?')
      .all(cardId) as { file_path: string; thumb_path: string | null }[]

    const info = db.prepare('DELETE FROM cards WHERE id = ?').run(cardId)
    return { paths, existed: info.changes > 0 }
  })

  const { paths, existed } = remove(id)
  if (!existed) return null

  deleteMediaFiles(mediaRoot, paths.flatMap((row) => [row.file_path, row.thumb_path]))
  return paths.length
}
