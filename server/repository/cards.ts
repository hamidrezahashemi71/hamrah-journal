import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { planLinkRefusal } from '../../shared/card-kinds/link.ts'
import { POSITION_FACT_COLUMNS } from '../../shared/card-kinds/position.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import { CardSchema, type Card, type UpdateCardInput } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { COLUMN_NAMES, COLUMN_PLACEHOLDERS, COLUMNS, ORDER } from './card-columns.ts'
import { assertTicketFree, CardLinkRefused } from './card-refusals.ts'
import { visible } from './card-visibility.ts'
import { getCardInAnyState } from './deleted-cards.ts'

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
 * What an UPDATE may write.
 *
 * Four columns are excluded, and `balance_at_plan_minor` is the one worth explaining. It is the
 * derived balance frozen at the moment the card was created (Part 3 §14), and "written once" was
 * previously guaranteed only by `UpdateCardInputSchema` omitting it at the HTTP boundary —
 * `data-integrity-reviewer` pointed out that a future caller building a patch by hand would not be
 * stopped by anything down here. Leaving it out of the SET makes the guarantee a property of the
 * data layer instead of a property of who calls it.
 *
 * `from_plan_card_id` is out for the same reason, from 11c′: the link is written once, when the
 * trade is recorded, and a patch built by hand must not be able to re-point it at another plan — or
 * at another account's, which is the check `createCard` makes and an UPDATE would skip. Only the DDL's
 * `ON DELETE SET NULL` clears it — which, since the soft delete (D-218), happens only with the account.
 *
 * `deleted_at` is out since 14e (D-218): only `deleted-cards.ts` marks and clears it, and a patch cannot do either.
 *
 * `kind` is out as well, since 11c′ (D-112). It used to stay in "because the DDL allows it; nothing in
 * the app offers it" — which is exactly the caller-property argument above. `data-integrity-reviewer`
 * showed what it cost once links exist: a plan patched to TRADE or NOTE left its recorded trades
 * pointing at a non-plan, dropped out of the open-plans list, and made `takeBackup` throw on every
 * run after. A card is the kind it was written as.
 */
const NEVER_UPDATED = ['id', 'kind', 'account_id', 'created_at', 'balance_at_plan_minor', 'from_plan_card_id', 'deleted_at', 'mt5_ticket']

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
export { CardLinkRefused, CardRefused, CardTicketTaken, cardHoldingTicket } from './card-refusals.ts'

/**
 * Which plans a new card's link may point at: `'live'` for anything written now — recording from a plan he has
 * deleted is refused — and `'as-recorded'` for a restore, whose trades may point at plans deleted since (D-218).
 */
export type LinkTargets = 'live' | 'as-recorded'

export function createCard(db: Db, card: Card, links: LinkTargets = 'live'): Card {
  const row = CardSchema.parse(card)
  assertLinkAllowed(db, row, links)
  assertTicketFree(db, row)
  db.prepare(`INSERT INTO cards (${COLUMNS}) VALUES (${COLUMN_PLACEHOLDERS})`).run(row)
  return row
}

/**
 * **D-091, enforced where every write passes** — the route, a restore, and whatever calls this next.
 *
 * A CHECK cannot look at the row a foreign key points to, so the kind and the account of the linked
 * card are checked here, against the rule in `shared/card-kinds/link.ts`. In the repository rather
 * than the route for D-087's reason: a guarantee that lives in the caller is a property of who calls,
 * and `restoreNewestBackup` calls `createCard` directly.
 *
 * Only on create. The link is write-once — `from_plan_card_id` is outside the UPDATE's SET clause —
 * so there is no second path to check.
 */
function assertLinkAllowed(db: Db, row: Card, links: LinkTargets): void {
  if (row.from_plan_card_id === null) return

  const find = links === 'live' ? getCard : getCardInAnyState
  const refusal = planLinkRefusal(row, find(db, row.from_plan_card_id))
  if (refusal !== null) throw new CardLinkRefused(refusal)
}

export function getCard(db: Db, id: string): Card | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM cards WHERE id = ? AND ${visible('live')}`).get(id)
  return row === undefined ? null : CardSchema.parse(row)
}

export function listCardsByDay(db: Db, accountId: string, day: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day = ? AND ${visible('live')} ${ORDER}`)
    .all(accountId, day)
  return rows.map((row) => CardSchema.parse(row))
}

/** `month` is 'YYYY-MM'. Months are derived from `day`, never stored (SPEC.md §3). */
export function listCardsByMonth(db: Db, accountId: string, month: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day LIKE ? AND ${visible('live')} ${ORDER}`)
    .all(accountId, `${month}-%`)
  return rows.map((row) => CardSchema.parse(row))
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
      `SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND kind IN (${BALANCE_KIND_SLOTS}) AND ${visible('live')} ${ORDER}`,
    )
    .all(accountId, ...BALANCE_KIND_IDS)
  return rows.map((row) => CardSchema.parse(row))
}

/**
 * The kinds a card can be recorded **from** — PLAN, today — read off `linkedFrom` rather than named,
 * for exactly the reason `BALANCE_KIND_IDS` is (D-061).
 */
const LINK_SOURCE_KIND_IDS: CardKindId[] = [
  ...new Set(CARD_KIND_LIST.flatMap((kind) => (kind.linkedFrom === null ? [] : [kind.linkedFrom]))),
]
const LINK_SOURCE_SLOTS = LINK_SOURCE_KIND_IDS.map(() => '?').join(', ')

/** `source.id, source.account_id, …` — the join below has two copies of every column. */
const SOURCE_COLUMNS = COLUMN_NAMES.map((column) => `source.${column}`).join(', ')

/**
 * `(source.symbol IS NOT NULL OR …)` — *"this card carries a position"*, in SQL, **built from the same
 * `POSITION_FACT_COLUMNS` the form reads** (11d). Written out by hand it would be the second copy of a
 * rule whose first copy is in `shared/`, and the day one of them gained a column the strip and the
 * form would disagree about which plans have a position. The names come from a constant, never input.
 */
const SOURCE_HAS_POSITION = `(${POSITION_FACT_COLUMNS.map((column) => `source.${column} IS NOT NULL`).join(' OR ')})`

/**
 * **The open plans**: every plan in the account **that has a position** and that no trade has been
 * recorded from yet (`PHASE2_PLAN_CARD_SPEC.md` Part 2 §9, narrowed on 11d).
 *
 * The strip answers *"what do I have working right now?"*, and a plan that is still only words —
 * *"waiting for London"* — has nothing working. Listed, it cluttered that answer and offered a "Record
 * the trade" button that could only create an empty `#trade`. The owner's browser pass found it.
 * Still a predicate, not a status: this narrows what the query asks, and adds no state.
 *
 * Derived at query time by a left join, never stored. A `PLACED / FILLED / CANCELLED` column would be
 * a second source of truth kept in step with the link by hand, and the day it drifted the list would
 * be wrong with nothing to show for it — D-003's reasoning, applied to a status instead of a balance.
 * Delete the trade and the plan is open again; delete the plan and it is simply gone, while the trade
 * keeps its link (D-218). **Both** sides filter deleted cards — the trade's inside the ON, or a left join
 * would drop the plan instead of reopening it.
 *
 * "Plan" is the feature's name, from the spec; which kinds count is `linkedFrom`'s answer. Ordered as
 * a day is — by the instant, then position, then id — so the list reads in the order he wrote them.
 * `idx_cards_from_plan` (migration 0004) is what keeps the join off a full scan.
 */
export function listOpenPlans(db: Db, accountId: string): Card[] {
  const rows: unknown[] = db.prepare(OPEN_PLANS_SQL).all(...openPlansParameters(accountId))
  return rows.map((row) => CardSchema.parse(row))
}

/**
 * The statement `listOpenPlans` runs, and its parameters — exported for the one test that must look at
 * **this** query rather than a copy of it: the `EXPLAIN QUERY PLAN` check that `idx_cards_from_plan` is
 * used. It used to explain a hand-written copy of the join, which said nothing once the real query grew
 * a predicate (`data-integrity-reviewer`, 11d).
 */
export const OPEN_PLANS_SQL = `SELECT ${SOURCE_COLUMNS}
         FROM cards AS source
         LEFT JOIN cards AS recorded ON recorded.from_plan_card_id = source.id AND ${visible('live', 'recorded')}
        WHERE source.account_id = ? AND ${visible('live', 'source')}
          AND source.kind IN (${LINK_SOURCE_SLOTS})
          AND ${SOURCE_HAS_POSITION}
          AND recorded.id IS NULL
        ORDER BY unixepoch(source.occurred_at, 'subsec'), source.sort_index, source.id`

export function openPlansParameters(accountId: string): string[] {
  return [accountId, ...LINK_SOURCE_KIND_IDS]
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

/** Read, merge, validate the whole row, then write — see updateAccount. */
export function updateCard(
  db: Db,
  id: string,
  patch: CardUpdate,
  updatedAt: string,
): Card | null {
  const current = getCard(db, id)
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
  const next = CardSchema.parse({ ...current, ...writable, updated_at: updatedAt })

  db.prepare(`UPDATE cards SET ${UPDATE_ASSIGNMENTS} WHERE id = @id`).run(next)

  return next
}
