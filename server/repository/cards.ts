import { BALANCE_KIND_IDS } from '../../shared/card-kinds/balance.ts'
import { COPY_ORIGIN_COLUMNS } from '../../shared/schemas/card-authorship.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import { NESTING_COLUMNS, SYNC_ONLY_STOP_COLUMNS, type UpdateCardInput } from '../../shared/schemas/card-input.ts'
import { EXCURSION_COLUMNS } from '../../shared/schemas/excursion-facts.ts'
import { EXIT_FACT_COLUMNS } from '../../shared/schemas/exit-facts.ts'
import { MISSED_COLUMNS, VERDICT_INPUTS } from '../../shared/schemas/missed-facts.ts'
import type { Db } from '../db/connection.ts'
import { clearBuild, oneRKept, PLAN_WRITE_ONCE_COLUMNS, refuseLinkedGradeEdit, unbuiltIfMoved } from './card-build.ts'
import { cardOfRow, COLUMN_NAMES, COLUMN_PLACEHOLDERS, COLUMNS, ORDER, rowOfCard } from './card-columns.ts'
import { assertCreateAllowed, assertDrawnAllowed, assertSettingsKnown, refuseRecordedStopEdit, refuseSyncOnlyEdit } from './card-refusals.ts'
import { appendRevision, AS_RECORDED, type AsRecorded, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'
import { withRef } from './card-ref.ts'
import { refuseOtherWriting, revisionBefore, withTextFollowing } from './card-writing.ts'

/**
 * All SQL for `cards`. See the note in accounts.ts for why rows are parsed on the way out and why ids and timestamps are arguments rather than ambient.
 *
 * Note what this file does NOT do: it never branches on `kind`, and it never names one. A card is
 * a row here; what a kind *means* is the registry's business (ARCHITECTURE.md §3), which is why a
 * fifth kind needs no change in this file. The one query that has to know which kinds move the
 * balance reads `balanceTerms` off the registry — see `BALANCE_KIND_IDS` below. Until day 9 it
 * spelled the kind out in SQL and this paragraph was not true; a guard test now keeps it true.
 */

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
 * `from_plan_card_id` is out for the same reason, from 11c′ — and `settles_card_id`, its result→trade twin, from
 * 0014 (23B-1c) — the link is written once, when the trade is recorded, and a patch built by hand must not re-point it at another plan — or
 * at another account's, which is the check `createCard` makes and an UPDATE would skip. Only the DDL's
 * `ON DELETE SET NULL` clears it — which, since the soft delete (D-218), happens only with the account.
 *
 * `deleted_at` is out since 14e (D-218): only `deleted-cards.ts` marks and clears it, and a patch cannot do either.
 *
 * `copied_from_account` and `copied_from_day` are out since 0025 (D-468): the paste writes them once.
 *
 * `scenario_group_id` is out since 0030 (PLAN-1): only `scenario-groups.ts` writes it, with the sibling's in one transaction.
 *
 * `starred` (0036, D-594) and `show_on_chart` (0065, D-961) are out: only `card-star.ts` and `plan-chart.ts` write them; `day_tack` (0087, D-1117): `card-tack.ts`, and the clears of a day move (below) and of a restore; `ref` (0067, D-975): `createCard` only; `triggered_at` (0068, D-978): `plan-trigger.ts` only.
 *
 * `missed_at`, `hypo_outcome`, `hypo_at` are out since 0043 (GREEN-3): only `plan-missed.ts` writes them.
 *
 * `kind` is out as well, since 11c′ (D-112). It used to stay in "because the DDL allows it; nothing in
 * the app offers it" — which is exactly the caller-property argument above. `data-integrity-reviewer`
 * showed what it cost once links exist: a plan patched to TRADE or NOTE left its recorded trades
 * pointing at a non-plan, dropped out of the open-plans list, and made `takeBackup` throw on every
 * run after. A card is the kind it was written as.
 */
const NEVER_UPDATED = ['id', 'kind', 'account_id', 'created_at', 'balance_at_plan_minor', 'from_plan_card_id', 'settles_card_id', 'deleted_at', 'mt5_ticket', 'plan_source', 'commission_minor', 'swap_minor', 'mt5_broker_time', 'mt5_position_ticket', 'scenario_group_id', ...SYNC_ONLY_STOP_COLUMNS, ...EXIT_FACT_COLUMNS, ...COPY_ORIGIN_COLUMNS, ...EXCURSION_COLUMNS, 'starred', 'show_on_chart', 'day_tack', 'trigger_required', 'triggered_at', 'ref', 'order_type', 'risk_typed_minor', 'risk_typed_at', ...MISSED_COLUMNS, ...PLAN_WRITE_ONCE_COLUMNS, ...NESTING_COLUMNS]

const UPDATE_ASSIGNMENTS = COLUMN_NAMES.filter((column) => !NEVER_UPDATED.includes(column))
  .map((column) => `${column} = @${column}`)
  .join(', ')

export interface DayCardCount {
  day: string
  count: number
}

/**
 * The refusal types moved to `card-refusals.ts` on day 18, with the ticket rule that joined them. They
 * are re-exported here because this is the module every caller already reaches for, and a rule about a
 * card write is a fact about `cards` wherever the code happens to sit.
 */
export { CardLinkRefused, CardTicketTaken, cardHoldingTicket } from './card-refusals.ts'
export { WriteRefused } from './refusals.ts'

/**
 * Which plans a new card's link may point at: `'live'` for anything written now — recording from a plan he has
 * deleted is refused — and `'as-recorded'` for a restore, whose trades may point at plans deleted since (D-218).
 */
export type LinkTargets = 'live' | AsRecorded

/**
 * Who writes a new card (FIELD-1E, D-602): an actor, whose write is the card's revision 0 — or a restore putting a row
 * back as the file recorded it, which appends nothing: the file's own history goes back after it (`restore-revisions.ts`).
 */
export function createCard(db: Db, card: Card, written: WrittenBy | AsRecorded): Card {
  const links: LinkTargets = written === AS_RECORDED ? AS_RECORDED : 'live'
  const row = withRef(db, CardSchema.parse(card), written === AS_RECORDED) // its reference id: the file's on a restore, else a free one (D-975)
  assertCreateAllowed(db, row, links) // its links, its ticket, its Settings names — and no risk typed afterwards but a restore's
  // The row and its revision 0 in one transaction — a savepoint inside a caller's (better-sqlite3 nests them).
  db.transaction(() => {
    db.prepare(`INSERT INTO cards (${COLUMNS}) VALUES (${COLUMN_PLACEHOLDERS})`).run(rowOfCard(row))
    if (written !== AS_RECORDED) appendRevision(db, { card: row, written, at: row.created_at, before: null })
  })()
  return row
}

export function getCard(db: Db, id: string): Card | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM cards WHERE id = ? AND ${visible('live')}`).get(id)
  return row === undefined ? null : cardOfRow(row)
}

export function listCardsByDay(db: Db, accountId: string, day: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day = ? AND ${visible('live')} ${ORDER}`)
    .all(accountId, day)
  return rows.map((row) => cardOfRow(row))
}

/** `month` is 'YYYY-MM'. Months are derived from `day`, never stored (SPEC.md §3). */
export function listCardsByMonth(db: Db, accountId: string, month: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day LIKE ? AND ${visible('live')} ${ORDER}`)
    .all(accountId, `${month}-%`)
  return rows.map((row) => cardOfRow(row))
}

/** The counts the month page puts on each day tab. */
export function countCardsByDayInMonth(db: Db, accountId: string, month: string): DayCardCount[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT day, COUNT(*) AS count
         FROM cards
        WHERE account_id = ? AND day LIKE ? AND ${visible('live')}
        GROUP BY day
        ORDER BY day`,
    )
    .all(accountId, `${month}-%`)
  return rows as DayCardCount[]
}

/**
 * The kinds the balance is derived from, **read off the registry** rather than named here.
 *
 * `balanceTerms` says this (`BALANCE_KIND_IDS`; since R-b a `#trade` too) — so a query that spelled `kind =
 * 'RESULT'` was restating a fact the registry owns, on the balance path, where being wrong is silent. A fifth
 * kind that moves the balance needs no change in this file, as ARCHITECTURE.md §3 and SPEC.md §9 require.
 *
 * Hoisted to module load: the registry is fixed by then, and rebuilding the placeholder string per
 * call would repeat the work on every month page and every day page.
 */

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
      `SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND kind IN (${BALANCE_KIND_SLOTS}) AND ${visible('live')} ${ORDER}`,
    )
    .all(accountId, ...BALANCE_KIND_IDS)
  return rows.map((row) => cardOfRow(row))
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
  return rows.map((row) => cardOfRow(row))
}

/**
 * The highest `sort_index` currently in that day, or null if the day is empty.
 * The "+1" is the domain's business, not this layer's. **Deleted cards count** (D-218): a restored card
 * keeps its index, so a card written since must not have been given it.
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

/** Read, merge, validate the whole row, then write — see updateAccount — and append what changed (FIELD-1E, D-602). */
export function updateCard(
  db: Db,
  id: string,
  patch: CardUpdate,
  updatedAt: string,
  written: WrittenBy,
): Card | null {
  const current = refuseOtherWriting(refuseLinkedGradeEdit(refuseRecordedStopEdit(refuseSyncOnlyEdit(getCard(db, id), patch), patch), patch), patch)
  if (current === null) return null

  /**
   * **The never-updated columns are dropped from the patch before the merge**, not only from the SET.
   *
   * Leaving them out of the SET alone kept the database right and made this function lie: a patch
   * naming `kind` was validated *as if* the kind had changed — refused outright for a plan with a
   * position, and for a words-only plan accepted and returned as a NOTE while the row stayed a PLAN.
   * Stripped here, the row that is validated, the row that is written and the row that is returned
   * are the same row (11c′, found by the test for D-112).
   */
  const writable = Object.fromEntries(
    Object.entries(patch).filter(([column]) => !NEVER_UPDATED.includes(column)),
  )
  const { row, rebuilt } = unbuiltIfMoved(current, oneRKept(withTextFollowing(current, { ...current, ...writable, updated_at: updatedAt }, writable), writable), writable) // a built plan moved keeps no derivation (PLAN-3) and its levels are judged (PLAN-CANCEL-1A); his marks and paragraphs follow his text (READ-1, NOTE-1A)
  const parsed = CardSchema.parse(row)
  // A missed plan's verdict was read from these (GREEN-3): one of them changed, it is cleared, to be read again.
  const stale = parsed.hypo_outcome !== null && VERDICT_INPUTS.some((column) => parsed[column] !== current[column])
  const moved = parsed.day !== current.day // a tack is its day's (0087, D-1117): a move to another day clears it, and an edit of its time does not
  const next = { ...parsed, ...(stale ? { hypo_outcome: null, hypo_at: null } : {}), ...(moved ? { day_tack: null } : {}) }
  assertSettingsKnown(db, next)
  // The one link a patch may move (0030): judged when it moves, against a live card. One left as it was is not re-judged.
  if (next.analysis_card_id !== current.analysis_card_id) assertDrawnAllowed(db, next, 'live')

  db.transaction(() => {
    if (moved) db.prepare(`UPDATE cards SET day_tack = NULL WHERE id = ? AND ${visible('live')}`).run(id) // BEFORE the UPDATE: the new day may hold the same place, and the index asks at that statement
    db.prepare(`UPDATE cards SET ${UPDATE_ASSIGNMENTS} WHERE id = @id`).run(rowOfCard(next))
    if (stale) db.prepare(`UPDATE cards SET hypo_outcome = NULL, hypo_at = NULL WHERE id = ? AND ${visible('live')}`).run(id)
    if (rebuilt) clearBuild(db, id)
    appendRevision(db, { card: next, written, at: updatedAt, before: revisionBefore(db, current) }) // an editor kind's seal reads from the text last recorded (D-966)
  })()

  return next
}
