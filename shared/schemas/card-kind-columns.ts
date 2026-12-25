import { AUTHORSHIP_COLUMNS } from './card-authorship.ts'
import { EXCURSION_COLUMNS } from './excursion-facts.ts'
import { EXIT_FACT_COLUMNS } from './exit-facts.ts'
import { LIVE_COLUMNS } from './live-facts.ts'
import { MISSED_COLUMNS } from './missed-facts.ts'
import { PLAN_CANCEL_COLUMNS } from './plan-cancel.ts'
import { PLAN_MARK_COLUMNS } from './plan-marks.ts'
import { PLAN_PARTS_COLUMNS } from './plan-parts.ts'
import { PLAN_BUILD_COLUMNS } from './plan-rules.ts'
import { SCENARIO_COLUMNS } from './scenario.ts'
import { TYPED_RISK_COLUMNS } from './typed-risk.ts'

/**
 * The columns whose legality depends on the kind. Everything else is common to every card.
 * If a fifth kind introduces another such column, it is added here and to that kind's
 * payload schema — nowhere else.
 */
export const KIND_CONDITIONAL_COLUMNS = [
  'timeframe',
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
  'setup_id', 'checklist_answers', 'plan_adherence', 'mistake_tags', 'mt5_position_ticket',
  ...SCENARIO_COLUMNS,
  ...EXIT_FACT_COLUMNS, ...AUTHORSHIP_COLUMNS, ...EXCURSION_COLUMNS,
  'entry_type', 'exit_why', ...MISSED_COLUMNS, // 0043
  'grade', ...PLAN_BUILD_COLUMNS, // 0051
  'analysis_symbol', // 0054
  ...LIVE_COLUMNS, // 0057 — `attached_to_card_id` is every kind's
  ...PLAN_MARK_COLUMNS, // 0068
  'order_type', // 0069 — a #trade's alone
  ...TYPED_RISK_COLUMNS, // 0071 — a #trade's alone
  ...PLAN_CANCEL_COLUMNS, // 0079 — a #plan's alone
  ...PLAN_PARTS_COLUMNS, // 0096 — a #plan's alone
] as const
