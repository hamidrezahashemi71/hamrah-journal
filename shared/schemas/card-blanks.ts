import type { COPY_ORIGIN_COLUMNS } from './card-authorship.ts'
import type { SYNC_ONLY_STOP_COLUMNS } from './card-input.ts'
import type { EXCURSION_COLUMNS } from './excursion-facts.ts'
import type { EXIT_FACT_COLUMNS } from './exit-facts.ts'
import type { MISSED_COLUMNS } from './missed-facts.ts'
import type { TYPED_RISK_COLUMNS } from './typed-risk.ts'

/**
 * A card created by a request: none of the six, nor the position behind it (0023), nor a result's exit facts (0024) —
 * only the day sync writes them — nor where a card was copied from (0025), which only the paste does, nor a trade's
 * excursion (0026), which only the read after its last exit does, nor a risk typed afterwards (0071), which only his
 * press on «تکمیل داده‌ها» does.
 *
 * Moved whole out of `card-input.ts` when 0071 would have taken that file past CLAUDE.md rule 11 (PLAYS-1C): the create
 * route (`createCardNow`) is its one reader, and the request schemas there never needed it.
 */
export const NO_RECORDED_STOPS = {
  stop_source: null, stop_set_broker_time: null, startup_stop_scaled: null,
  startup_target_scaled: null, close_stop_scaled: null, close_target_scaled: null, mt5_position_ticket: null,
  exit_price_scaled: null, exit_price_scale: null, exit_reason: null, closed_volume_lots_hundredths: null, order_type: null,
  copied_from_account: null, copied_from_day: null,
  mfe_price_scaled: null, mae_price_scaled: null, avg_exit_price_scaled: null, excursion_timeframe: null,
  scenario_group_id: null, // a plan joins a group through the scenario route, after it exists (0030)
  missed_at: null, hypo_outcome: null, hypo_at: null, // a plan is marked missed by its own press, after it exists (0043)
  risk_typed_minor: null, risk_typed_at: null, // a closed trade's risk is typed by its own press, after it closed (0071)
} as const satisfies Record<
  | (typeof SYNC_ONLY_STOP_COLUMNS)[number] | 'mt5_position_ticket' | 'scenario_group_id' | (typeof EXIT_FACT_COLUMNS)[number] | 'order_type'
  | (typeof COPY_ORIGIN_COLUMNS)[number] | (typeof EXCURSION_COLUMNS)[number] | (typeof MISSED_COLUMNS)[number]
  | (typeof TYPED_RISK_COLUMNS)[number], null
>
