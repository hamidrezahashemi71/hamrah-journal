import type { FreshOrderEnd } from '../../shared/live-guard/order-end.ts'
import type { Db } from '../db/connection.ts'

/**
 * **The executor's orders that ended unfilled and were written since `sinceMs`** (ORDER-END-1 part 2, D-1138) — REMOVED or
 * EXPIRED, with no doubt (EXEC-SENT-1's settlements have their own line), each with its plan's ref, symbol and side. A READ, and
 * nothing else: the order-end listener runs after the loop's passes and holds no `Db` (`order-end-voice.ts`). Which of these he
 * is told of is the pure rule's (`shared/live-guard/order-end.ts`) — his own cancel, a hand removal, a stale end — so the
 * page's toast and the window judge the same rows the same way.
 *
 * `updated_at` bounds it from below — the run's start and the last two minutes — and is NOT the end's moment: a cancel's
 * refusal arriving after the end writes it again (`markCancelRefused`); the rule's own freshness of `ended_broker` and the
 * listener's decided set hold that (data-integrity-reviewer's m1). **The plan side is read in every state**
 * (`cards-visibility.test.ts`'s `UNFILTERED`): PLAN_CLOSED is written exactly when the plan went to the bin, and the order is
 * his whatever became of its plan since. Cheap at 5 s: the statuses and the stamp bound it before the join.
 */
export function listFreshOrderEnds(db: Db, sinceMs: number): FreshOrderEnd[] {
  return db.prepare(
    `SELECT o.id, o.account_id, o.status, o.doubt, o.cancel_reason, o.cancel_refusal, o.ended_cause, o.cancel_price, o.ended_broker,
            o.expires_broker, o.expires_at, o.updated_at, p.ref AS plan_ref, p.symbol, p.direction
       FROM executor_orders AS o LEFT JOIN cards AS p ON p.id = o.plan_card_id
      WHERE o.status IN ('REMOVED', 'EXPIRED') AND o.doubt IS NULL AND unixepoch(o.updated_at, 'subsec') >= @since
      ORDER BY o.ended_broker, o.id`,
  ).all({ since: sinceMs / 1000 }) as FreshOrderEnd[]
}
