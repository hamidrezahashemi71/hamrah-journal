import { planGates, type PlanGateAnswer } from '../../shared/executor/plan-gates.ts'
import { NO_STAND_INS } from '../../shared/executor/one-order-gate.ts'
import { NO_ORDERS } from '../../shared/executor/plan-orders.ts'
import type { PlanDraft } from '../../shared/schemas/plan-draft.ts'
import { setupOutside } from '../../shared/survive/setup-lock.ts'
import { getAccount } from '../repository/accounts.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { getSetupInUse } from '../repository/setups.ts'
import { dayFactsOf, freshJudged } from './day-facts.ts'
import type { ExecutorDeps } from './service.ts'

/**
 * **The plan form's live rows** (PLAN-2 item 3, D-765): S1–S6 of a plan not yet saved, on the same day's facts the send
 * dialog reads (`dayFactsOf`). A read: it writes nothing, and it asks MetaTrader nothing — the guard's last judging is
 * what it judges against, as the dialog does. Null for an account that does not exist.
 *
 * Beside the rows, the setup lock (SURVIVE-1 §3): the draft's setup against the account's list, by name.
 */
export function previewPlan(deps: ExecutorDeps, draft: PlanDraft): PlanGateAnswer | null {
  const account = getAccount(deps.db, draft.account_id)
  if (account === null) return null
  const instant = deps.now()
  const setup = draft.setup_id === null ? null : getSetupInUse(deps.db, draft.setup_id)
  const outside = setupOutside(getGuardSettings(deps.db, account.id).allowed_setups, setup)
  return planGates({
    ...dayFactsOf(deps, account, freshJudged(deps, account.id, instant), instant),
    plan: {
      id: draft.card_id ?? '', day: draft.day, open: true,
      symbol: draft.symbol, direction: draft.direction, entry_price_scaled: draft.entry_price_scaled, stop_price_scaled: draft.stop_price_scaled,
      target_price_scaled: draft.target_price_scaled, volume_lots_hundredths: draft.volume_lots_hundredths, scenario_group_id: null,
      target2_price_scaled: draft.target2_price_scaled, part1_lots_hundredths: draft.part1_lots_hundredths,
      setup_rr_min_hundredths: setup?.rr_min_hundredths ?? null,
      own_orders: NO_ORDERS, // the plan's moment judges no S7 (`shared/executor/plan-gates.ts`)
      stand_ins: NO_STAND_INS,
      awaiting_trigger: false, // the plan moment leaves the trigger to the send (S1, UX-8 A2)
    },
  }, outside)
}
