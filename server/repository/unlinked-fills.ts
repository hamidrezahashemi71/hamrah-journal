import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { countDoubtsInLife, listDoubtsInLife } from './executor-settles.ts'

/**
 * **The executor's fills that a #trade holds with no plan** (UX-9 4a, D-1012; the owner's count, his Q1). Read only.
 *
 * A live trade is counted when it names no plan and its position is the one the executor's FILLED answer named for
 * an order of a live plan **of the same account**. The match is exact: the ledger's `position_ticket` (the EA's own
 * answer) against the trade's `mt5_position_ticket` — no MetaTrader numbering is assumed (D-233, D-704). A plan in the
 * bin, or one destroyed for good, cannot be linked, so its trade is not counted.
 *
 * What the ledger cannot see is said beside it (data-integrity-reviewer, M6), so a count of 0 is never read as proof:
 * an order of a plan still unanswered (SENT), never answered with its end (PLACED), filled with no position named, or
 * refused DUPLICATE_ID after the EA's restart — any of them may hide a fill.
 */
export interface UnlinkedFill {
  readonly account: string
  readonly day: string
  readonly occurred_at: string
  readonly position: string
  readonly plan_ref: string | null
  readonly plan_occurred_at: string
}

export interface UnnamedOrders {
  readonly account: string
  readonly status: string
  readonly refusal: string | null
  readonly n: number
}

export function listUnlinkedFills(db: Db, tradeKind: string): UnlinkedFill[] {
  return db
    .prepare(
      `SELECT a.name AS account, t.day AS day, t.occurred_at AS occurred_at, t.mt5_position_ticket AS position,
              p.ref AS plan_ref, p.occurred_at AS plan_occurred_at
         FROM cards AS t
         JOIN executor_orders AS o ON o.account_id = t.account_id AND o.position_ticket = t.mt5_position_ticket
         JOIN cards AS p ON p.id = o.plan_card_id AND p.account_id = t.account_id AND ${visible('live', 'p')}
         JOIN accounts AS a ON a.id = t.account_id
        WHERE t.kind = ? AND t.from_plan_card_id IS NULL AND ${visible('live', 't')}
        ORDER BY a.name, unixepoch(t.occurred_at, 'subsec'), t.id`,
    )
    .all(tradeKind) as UnlinkedFill[]
}

/**
 * The same "cannot rule out an order" rule S7 reads (`outcomeUnknown`), so this line and the send dialog agree (M6) — and,
 * since EXEC-SENT-1 (D-1102), only while nobody has settled the row: settled, it is found (its status) or not placed.
 * `unlinked-fills.integration.test.ts` holds the two equal row by row.
 */
const DEFINITE = DEFINITE_REFUSALS.map((code) => String(code)).join(', ')

/**
 * **An unsettled doubt whose order's window is not over counts as live wherever its row would be lost** (EXEC-SENT-1, D-1103):
 * the account's delete (§2.6) and a restore's `refuseLosingLiveOrders`. Here, where core already reads the definite list
 * (C13: no second file of core reaches into the executor for it).
 */
export const countUnclearInLife = (db: Db, accountId: string, now: string): number => countDoubtsInLife(db, accountId, now, DEFINITE_REFUSALS)
export const listUnclearInLife = (db: Db, now: string): string[] => listDoubtsInLife(db, now, DEFINITE_REFUSALS)

export function listUnnamedOrders(db: Db): UnnamedOrders[] {
  return db
    .prepare(
      `SELECT a.name AS account, o.status AS status, o.refusal AS refusal, COUNT(*) AS n
         FROM executor_orders AS o JOIN accounts AS a ON a.id = o.account_id
        WHERE o.plan_card_id IS NOT NULL
          AND (o.status IN ('SENT', 'PLACED') OR (o.status = 'FILLED' AND o.position_ticket IS NULL)
               OR (o.status = 'REFUSED' AND o.settled_by IS NULL AND (o.refusal = 'DUPLICATE_ID'
                   OR (o.refusal = 'SEND_FAILED' AND (o.retcode IS NULL OR o.retcode NOT IN (${DEFINITE}))))))
        GROUP BY a.name, o.status, o.refusal
        ORDER BY a.name, o.status`,
    )
    .all() as UnnamedOrders[]
}
