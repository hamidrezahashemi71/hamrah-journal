/**
 * The column list and reading order of `cards`, shared by `cards.ts` and `deleted-cards.ts`.
 *
 * Moved out of `cards.ts` on 14e (D-218) when the soft delete gave `cards` a second file of SQL. Two files each
 * holding a copy of the list is exactly what the note on `COLUMN_NAMES` warns about, so they share this one.
 */

/**
 * Every column of `cards`, in DDL order. One list, used by every read and by the INSERT, so a
 * column added in a migration is added here once and the row schema (D-019) proves the two agree.
 */
export const COLUMN_NAMES = [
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
  'settles_card_id',
  'sort_index',
  'created_at',
  'updated_at',
  'deleted_at',
  'mt5_ticket',
  'commission_minor',
  'swap_minor',
  'mt5_broker_time',
  'amount_minor',
  'stop_source',
  'stop_set_broker_time',
  'startup_stop_scaled',
  'startup_target_scaled',
  'close_stop_scaled',
  'close_target_scaled',
  'pyramid_id',
  'leg_index',
] as const

export const COLUMNS = COLUMN_NAMES.join(', ')

/**
 * `@id, @account_id, …` — the named parameters of the INSERT, built from the same list.
 *
 * Derived rather than written out beside it: the two lists have to agree in order *and* in
 * membership, and the failure when they do not is a value silently landing in the wrong column.
 * The DDL was rebuilt once already today; this is the list that would have to be edited twice.
 */
export const COLUMN_PLACEHOLDERS = COLUMN_NAMES.map((column) => `@${column}`).join(', ')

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
export const ORDER = "ORDER BY unixepoch(occurred_at, 'subsec'), sort_index, id"
