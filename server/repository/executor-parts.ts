import type { LedgerPair } from '../../shared/order-halves.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { cardOfRow, COLUMNS as CARD_COLUMNS } from './card-columns.ts'
import { getExecutorOrder } from './executor-orders.ts'

/**
 * **The halves of a two-target send, read from the ledger** (PLAN-PARTS-2, D-1239; 0096's `part_of`) — half 2 names half 1.
 */

/** The other half of an order's send, whichever of the two it is; null for an order that is no half. */
export function otherHalfOf(db: Db, id: string): ExecutorOrder | null {
  const row = db
    .prepare('SELECT id FROM executor_orders WHERE part_of = @id OR id = (SELECT part_of FROM executor_orders WHERE id = @id)')
    .get({ id }) as { id: string } | undefined
  return row === undefined ? null : getExecutorOrder(db, row.id)
}

/**
 * The halves that may be waiting in MetaTrader whatever their row says (D-1242): sent and not answered, placed, or refused with
 * nothing settled — a CANCEL_ALL would take each of them. A definite refusal is among them, which costs nothing.
 */
export function listHalvesMaybeWaiting(db: Db, accountId: string, login: number): ExecutorOrder[] {
  const rows = db
    .prepare(`SELECT id FROM executor_orders WHERE account_id = ? AND login = ? AND part IS NOT NULL
                AND (status IN ('SENT', 'PLACED') OR (status = 'REFUSED' AND settled_by IS NULL))`)
    .all(accountId, login) as { id: string }[]
  return rows.flatMap(({ id }) => getExecutorOrder(db, id) ?? [])
}

/**
 * **The plans the executor placed an order for, each holding that order's ticket** (D-708) — for the day sync's facts
 * (`readSyncFacts`) only. A plan's `mt5_ticket` is written once, at its creation (`NEVER_UPDATED`), so the PLACED answer
 * never writes it; the sync reads the ledger's `ORDER:<n>` here instead, as if the plan held it. So the D-359 paths stay exact
 * and stay one: the fill is recorded from this plan (`planForDeal`) and the order is never proposed again as a #plan of its own.
 * Live plans holding no ticket of their own; the newest placed order of each. The card itself is not changed. An executor
 * order's unfilled end no longer closes its plan (UX-9, M3): `listExecutorTickets` keeps every one of them the plan's own.
 *
 * **A two-target plan is lent twice, once with each half's ticket** (PLAN-PARTS-2, D-1240): its two fills are two positions, and
 * each #trade finds the one plan by its own order — so the link, the fill's sound and the pause rule hold for both.
 */
export function listExecutorTicketedPlans(db: Db, accountId: string): Card[] {
  const rows = db
    .prepare(
      `SELECT ${CARD_COLUMNS}, executor_ticket
         FROM cards JOIN (SELECT id AS order_id, plan_card_id AS order_plan, order_ticket AS executor_ticket, COALESCE(part_of, id) AS order_send
                            FROM executor_orders WHERE order_ticket IS NOT NULL) ON order_plan = cards.id
        WHERE account_id = ? AND mt5_ticket IS NULL AND ${visible('live')}
          AND order_send = (SELECT COALESCE(newest.part_of, newest.id) FROM executor_orders AS newest
                             WHERE newest.plan_card_id = cards.id AND newest.order_ticket IS NOT NULL
                             ORDER BY unixepoch(newest.created_at, 'subsec') DESC, newest.id DESC LIMIT 1)
        ORDER BY cards.id, order_id`,
    )
    .all(accountId) as (Record<string, unknown> & { executor_ticket: string })[]
  return rows.map(({ executor_ticket, ...row }) => ({ ...cardOfRow(row), mt5_ticket: executor_ticket }))
}

/** Which half each position of the account was opened by (D-1243) — `POSITION:<n>` → 1 or 2, for the halves the EA said were filled. */
export function partsOfPositions(db: Db, accountId: string): ReadonlyMap<string, 1 | 2> {
  const rows = db
    .prepare(`SELECT position_ticket, part FROM executor_orders WHERE account_id = ? AND part IS NOT NULL AND position_ticket IS NOT NULL ORDER BY unixepoch(created_at, 'subsec'), id`)
    .all(accountId) as { position_ticket: string; part: 1 | 2 }[]
  return new Map(rows.map((row) => [row.position_ticket, row.part]))
}

/** Every two-target send of this account on this login, as its two orders (D-1241) — numbers are per broker server, so per login. */
export function listOrderPairs(db: Db, accountId: string, login: number): LedgerPair[] {
  const rows = db
    .prepare(
      `SELECT one.id AS one_id, one.order_ticket AS one_ticket, two.id AS two_id, two.order_ticket AS two_ticket
         FROM executor_orders AS two JOIN executor_orders AS one ON one.id = two.part_of
        WHERE two.account_id = ? AND two.login = ? ORDER BY two.id`,
    )
    .all(accountId, login) as { one_id: string; one_ticket: string | null; two_id: string; two_ticket: string | null }[]
  return rows.map((row) => ({ first: { id: row.one_id, order_ticket: row.one_ticket }, second: { id: row.two_id, order_ticket: row.two_ticket } }))
}
