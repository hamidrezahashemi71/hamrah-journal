import { kindFilledFrom } from '../../shared/card-kinds/index.ts'
import type { PlanFill } from '../../shared/live-guard/plan-fill.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **The #trades written from a plan's fill since an instant** (DESK-NOTIFY-1 part B, D-1098) — every account's, for the
 * fill's listener after the guard's tick: the kind a deal opens (the registry's, never a literal), live (the trade's
 * `visible`), linked to a plan, from a MetaTrader `DEAL:` ticket, and created at or after `sinceMs` — `unixepoch` reads the
 * stored offset as `Date.parse` does; whole seconds, so the bound is floored. The order's own facts are the trade's (a leg
 * has its own lots), the plan's where the trade has none; the plan's reference id names it. **The plan side reads every
 * state** (`cards-visibility.test.ts`'s `UNFILTERED`): a fill is his position whatever became of its plan since. Cheap
 * at 5 s: the read is bounded by the kind and the plan link before `unixepoch` runs (D-1098 says the measured time).
 */
export function listFreshPlanTrades(db: Db, sinceMs: number): PlanFill[] {
  const trade = kindFilledFrom('DEAL', 'opening')
  if (trade === null) return []
  return db.prepare(
    `SELECT t.account_id, t.mt5_ticket, t.created_at, t.occurred_at, t.mt5_broker_time,
            COALESCE(t.symbol, p.symbol) AS symbol, COALESCE(t.direction, p.direction) AS direction,
            COALESCE(t.volume_lots_hundredths, p.volume_lots_hundredths) AS volume_lots_hundredths, p.ref AS plan_ref
       FROM cards AS t JOIN cards AS p ON p.id = t.from_plan_card_id
      WHERE t.kind = @kind AND t.from_plan_card_id IS NOT NULL AND t.mt5_ticket LIKE 'DEAL:%' AND ${visible('live', 't')}
        AND unixepoch(t.created_at) >= @since
      ORDER BY t.occurred_at, t.mt5_ticket`,
  ).all({ kind: trade.id, since: Math.floor(sinceMs / 1000) }) as PlanFill[]
}
