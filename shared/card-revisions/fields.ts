import type { Card } from '../schemas/card.ts'

/**
 * **Which of a card's columns its history watches** (FIELD-1E, D-603). Every column of `cards` is in exactly one of the
 * two lists below — `fields.test.ts` fails on a column in neither, so a column added by a later migration cannot slip
 * past the history unnoticed: whoever adds it decides, here, which list it joins.
 *
 * **Not watched** — bookkeeping, or a fact with its own way of being told:
 * - `id`, `account_id`, `kind`, `created_at`: written once and never changed (`NEVER_UPDATED`);
 * - `updated_at`, `sort_index`: the server's own, moved by every write and by a day move;
 * - `deleted_at`: the bin has its own list and its own restore (14e) — owner's ruling, write-path table;
 * - `starred`: ★ is not a card edit (D-594); `day_tack`: nor is «سنجاق», the day's mark (0087, D-1117);
 * - `moved_to_index`, `moved_to_at`: where he moved it to in its day's list — structure, not an edit, as ★ (0091, D-1179);
 * - `balance_at_plan_minor`: the balance frozen when the plan was written, never edited;
 * - `scenario_group_id`: the either/or pairing, set by its own press (owner's ruling, write-path table);
 * - `missed_at`, `hypo_outcome`, `hypo_at`: «از دست رفت» is its own press, and the verdict a reading of bars (0043).
 * - `plan_sources` and the four rule columns still written once: what «ساخت #plan» derived, with the plan, never edited
 *   (0051) — the row holds them, and a backup; a figure he types afterwards is its own column's line, and the side or
 *   symbol change that clears them (`card-build.ts`) is the line that says so. **The invalidation is watched since
 *   PLAN-CANCEL-1A** (0079, D-1043): his to edit in the form's «لغو ساختاری» box, as the structural cancel, its reason
 *   and «ساعت انقضا» beside it — and the engine reads a level's moment from its line (`plan-levels.ts`).
 * - `live_revision_id`: which of its trade's revisions a #live was born from — bookkeeping, written once (0057);
 * - `attached_to_card_id`: the card this one is drawn under — his drag, its own route, as ★ (0057, AMENDMENT A).
 * - `body_marks`: his size, colour and bold on the text — presentation, its own route, as ★ (0058, READ-1).
 * - `body_blocks`: a #note's headings, lists, blocks and directions — presentation, as the marks (0066, NOTE-1A).
 * - `trigger_required`: a plan made from a prep level — written once at its create (0068, UX-8 A2).
 * - `triggered_at`: his «تریگر زد» on a prep-born #plan — a press, its own route, as «از دست رفت» (0068, UX-8 A2).
 * - `target_rule`: whether the target is the form's 1R price — the target's own line is the edit; the mark follows it (0068, A3).
 * - `risk_typed_at`: the moment of a risk typed afterwards — the amount's line is the press's one line (0071, his Q2).
 *
 * Everything else is watched, his columns and the broker facts a sync fills alike.
 */
export const UNTRACKED_FIELDS = [
  'id', 'ref', 'account_id', 'kind', 'created_at', 'updated_at', 'sort_index', 'deleted_at', 'starred', 'show_on_chart', 'day_tack', 'moved_to_index', 'moved_to_at', 'balance_at_plan_minor',
  'scenario_group_id', 'missed_at', 'hypo_outcome', 'hypo_at',
  'plan_sources', 'at_1r_action', 'leg2_condition', 'exit_by_minute',
  'live_revision_id', 'attached_to_card_id', 'body_marks', 'body_blocks', 'trigger_required', 'triggered_at', 'target_rule',
  'risk_typed_at',
] as const satisfies readonly (keyof Card)[]

export const TRACKED_FIELDS = [
  'day', 'occurred_at', 'timeframe', 'body', 'profit_minor', 'loss_minor', 'symbol', 'direction', 'entry_price_scaled',
  'stop_price_scaled', 'target_price_scaled', 'volume_lots_hundredths', 'risk_input_mode', 'risk_pct_bp', 'plan_source',
  'from_plan_card_id', 'settles_card_id', 'mt5_ticket', 'commission_minor', 'swap_minor', 'mt5_broker_time', 'amount_minor',
  'stop_source', 'stop_set_broker_time', 'startup_stop_scaled', 'startup_target_scaled', 'close_stop_scaled',
  'close_target_scaled', 'pyramid_id', 'leg_index', 'setup_id', 'checklist_answers', 'plan_adherence', 'mistake_tags',
  'mt5_position_ticket', 'exit_price_scaled', 'exit_price_scale', 'exit_reason', 'author', 'author_source_id',
  'copied_from_account', 'copied_from_day', 'mfe_price_scaled', 'mae_price_scaled', 'avg_exit_price_scaled',
  'excursion_timeframe', 'closed_volume_lots_hundredths', 'scenario_label', 'analysis_card_id',
  'entry_type', 'exit_why', 'grade', 'analysis_symbol', 'live_of_card_id', 'order_type', 'risk_typed_minor',
  'invalidation_kind', 'invalidation_level_scaled', 'structural_cancel_price_scaled', 'structural_cancel_reason', 'plan_expiry_broker_minute', // 0079
  'target2_price_scaled', 'part1_lots_hundredths', // 0096 — his figures, as the target and the volume beside them
] as const satisfies readonly (keyof Card)[]

export type TrackedField = (typeof TRACKED_FIELDS)[number]

/**
 * **A plan's closure is a line of its history, though it is not a column** (owner's answer to Q3): the broker ending
 * the order (`sync`), and his «پس گرفتن» and its reopening (`owner`). Its values are `plan_closures.source` — `BROKER`,
 * `WITHDRAWN`, and since 0077 `EXPIRED` (his press or the journal's) and `LAPSED` (the journal's, `system`) — `MISSED`
 * (GREEN-3), and null for an open plan.
 */
export const PLAN_CLOSURE_FIELD = 'plan_closure'

/** **«تمدید…»** (SCAN-2, D-1268), no column either: the broker minute an expired plan was extended to, on the line that lifted its closure. */
export const PLAN_EXTENDED_FIELD = 'plan_extended'

/** The columns SQLite holds as JSON text (0023) — compared as values, written into the history as their object or list. */
export const JSON_FIELDS = ['checklist_answers', 'mistake_tags'] as const satisfies readonly TrackedField[]

/** The one watched instant: two spellings of one moment (`+03:30` and `Z`) are not a change. */
export const INSTANT_FIELDS = ['occurred_at'] as const satisfies readonly TrackedField[]
