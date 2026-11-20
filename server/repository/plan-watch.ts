import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **The #plans SIG-A's condition engine watches, read from the journal** (D-860). Which of them it watches is the pass's
 * to decide (`server/plan-conditions/candidates.ts`); this only reads.
 *
 * "Has a rule to watch" names no kind: 0051's CHECKs hold the five rule columns to a #plan, so a row holding one is a
 * plan. A plan typed by hand holds none, and nothing is evaluated for it.
 */
// A structural cancel is a rule too (0079, PLAN-CANCEL-1A): a plan with only that is watched for its touch.
const HAS_A_RULE = "(plan.invalidation_kind IS NOT NULL OR plan.at_1r_action IS NOT NULL OR plan.leg2_condition = 'FRESH_M5_SIGNAL' OR plan.exit_by_minute IS NOT NULL OR plan.structural_cancel_price_scaled IS NOT NULL)"

/**
 * **Each live plan with a rule, by the tickets of the positions it leads to** — three ways, each a ticket MetaTrader
 * gave: the order or position the plan holds itself (a position's id is the ticket of the order that opened it, so
 * `ORDER:n` and `POSITION:n` name position `n` alike); the executor's order and its fill (EXEC-1's ledger, before the
 * sync has recorded the trade); and the position of a live #trade recorded from it (`listScenarioPositions`' two ways,
 * with the ledger's). Tickets only: which position is open is MetaTrader's to say.
 */
export function listPlanPositionTickets(db: Db, accountId: string): { readonly plan_id: string; readonly ticket: string }[] {
  return db
    .prepare(
      `SELECT plan.id AS plan_id, plan.mt5_ticket AS ticket
         FROM cards AS plan
        WHERE plan.account_id = @accountId AND plan.mt5_ticket IS NOT NULL AND ${HAS_A_RULE} AND ${visible('live', 'plan')}
        UNION
       SELECT plan.id AS plan_id, ledger.order_ticket AS ticket
         FROM cards AS plan
         JOIN executor_orders AS ledger ON ledger.plan_card_id = plan.id AND ledger.order_ticket IS NOT NULL
        WHERE plan.account_id = @accountId AND ${HAS_A_RULE} AND ${visible('live', 'plan')}
        UNION
       SELECT plan.id AS plan_id, ledger.position_ticket AS ticket
         FROM cards AS plan
         JOIN executor_orders AS ledger ON ledger.plan_card_id = plan.id AND ledger.position_ticket IS NOT NULL
        WHERE plan.account_id = @accountId AND ${HAS_A_RULE} AND ${visible('live', 'plan')}
        UNION
       SELECT plan.id AS plan_id, recorded.mt5_position_ticket AS ticket
         FROM cards AS plan
         JOIN cards AS recorded ON recorded.from_plan_card_id = plan.id AND ${visible('live', 'recorded')}
        WHERE plan.account_id = @accountId AND recorded.mt5_position_ticket IS NOT NULL AND ${HAS_A_RULE} AND ${visible('live', 'plan')}
        ORDER BY plan_id, ticket`,
    )
    .all({ accountId }) as { plan_id: string; ticket: string }[]
}

/** The live plans with a rule among `ids`, in the order a day reads. */
export function listWatchablePlans(db: Db, accountId: string, ids: readonly string[]): Card[] {
  if (ids.length === 0) return []
  const slots = ids.map(() => '?').join(', ')
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards AS plan WHERE plan.account_id = ? AND plan.id IN (${slots}) AND ${HAS_A_RULE} AND ${visible('live', 'plan')} ORDER BY unixepoch(plan.occurred_at, 'subsec'), plan.sort_index, plan.id`)
    .all(accountId, ...ids)
  return rows.map((row) => cardOfRow(row))
}
