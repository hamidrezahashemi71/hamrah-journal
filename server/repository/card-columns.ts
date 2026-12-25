import { CardSchema, type Card } from '../../shared/schemas/card.ts'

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
  'setup_id',
  'checklist_answers',
  'plan_adherence',
  'mistake_tags',
  'mt5_position_ticket',
  'exit_price_scaled',
  'exit_price_scale',
  'exit_reason',
  'author',
  'author_source_id',
  'copied_from_account',
  'copied_from_day',
  'mfe_price_scaled',
  'mae_price_scaled',
  'avg_exit_price_scaled',
  'excursion_timeframe',
  'closed_volume_lots_hundredths',
  'scenario_group_id',
  'scenario_label',
  'analysis_card_id',
  'starred', // 0036
  'entry_type', // 0043
  'exit_why',
  'missed_at',
  'hypo_outcome',
  'hypo_at',
  'grade', // 0051
  'plan_sources',
  'invalidation_kind',
  'invalidation_level_scaled',
  'at_1r_action',
  'leg2_condition',
  'exit_by_minute',
  'analysis_symbol', // 0054
  'live_of_card_id', // 0057
  'live_revision_id',
  'attached_to_card_id',
  'body_marks', // 0058
  'show_on_chart', // 0065
  'body_blocks', // 0066
  'ref', // 0067
  'trigger_required', 'triggered_at', 'target_rule', // 0068
  'order_type', // 0069
  'risk_typed_minor', 'risk_typed_at', // 0071
  'structural_cancel_price_scaled', 'structural_cancel_reason', 'plan_expiry_broker_minute', // 0079
  'day_tack', // 0087
  'moved_to_index', 'moved_to_at', // 0091
  'target2_price_scaled', 'part1_lots_hundredths', // 0096
] as const

export const COLUMNS = COLUMN_NAMES.join(', ')

/**
 * **The columns SQLite holds as JSON text** (0023, and a built plan's derivation, 0051): objects and an array on the
 * card, a string in the table.
 * Every read of a `cards` row goes through `cardOfRow` and both writes of a whole row through `rowOfCard`, so the
 * text never leaves this layer and a card never reaches the driver holding something it cannot bind.
 *
 * Text that is not JSON is handed on as it is, for `CardSchema` to refuse by name — never swallowed into a null.
 */
const JSON_COLUMNS = ['checklist_answers', 'mistake_tags', 'plan_sources', 'body_marks', 'body_blocks'] as const

function decoded(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

export function cardOfRow(row: unknown): Card {
  const columns = row as Record<string, unknown>
  return CardSchema.parse({ ...columns, ...Object.fromEntries(JSON_COLUMNS.map((column) => [column, decoded(columns[column])])) })
}

/** The card as the INSERT and the UPDATE bind it: its JSON columns as text, every other value as it is. */
export function rowOfCard(card: Card): Record<string, unknown> {
  return { ...card, ...Object.fromEntries(JSON_COLUMNS.map((column) => [column, card[column] === null ? null : JSON.stringify(card[column])])) }
}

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
