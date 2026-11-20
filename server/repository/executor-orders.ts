import type { Ack, CancelReason, CancelRefusalCode } from '../../shared/executor/protocol.ts'
import { CANCEL_REFUSAL_CODES } from '../../shared/executor/protocol.ts'
import { END_GRACE_MS, ExecutorOrderSchema, LIVE_FOR_MS, LIVE_STATUSES, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { cardOfRow, COLUMNS as CARD_COLUMNS } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **All SQL for the executor ledger** (`executor_orders`, migration 0044; EXEC-1 item 6). One row per PLACE request
 * the journal wrote, and the EA's latest answer to it.
 *
 * - **Written with its file**: the send inserts the row and writes the request inside one transaction, and a write
 *   that throws rolls the row back — never a row whose file was not written. Nothing here deletes a row.
 * - **A cancel is marked after its file is in place** (scope-warden's condition 7): `markCancelled` runs once the
 *   CANCEL file is renamed in, and only onto a row with no cancel yet — the once-per-order rule.
 * - **Answers in order**: `applyAck` writes answer `n` only onto a row whose last is `n − 1`.
 * - Instants arrive as arguments — this layer has no clock.
 *
 * The account's delete takes the rows by cascade; its confirmation names the live ones (rule 6).
 */
const COLUMN_LIST = [
  'id', 'account_id', 'plan_card_id', 'login', 'status', 'refusal', 'retcode', 'risk_minor', 'expires_broker',
  'order_ticket', 'position_ticket', 'cancel_id', 'cancel_reason', 'cancel_refusal', 'cancel_at',
  'cancel_price', 'cancel_when', 'expiry_kind', 'ended_broker', 'ended_cause', // 0074, UX-10C
  'expires_at', 'replaces', // 0078, UX-11A2
  'last_ack_n', 'created_at', 'updated_at',
] as const
const COLUMNS = COLUMN_LIST.join(', ')
const VALUES = COLUMN_LIST.map((column) => `@${column}`).join(', ')
const LIVE = LIVE_STATUSES.map((status) => `'${status}'`).join(', ')
/**
 * Live, and inside the window an order can be live at all (`isLiveAt`): its own end and five minutes, or — written
 * before 0078 — 65 minutes from its writing (UX-11A2 item 6). Bound `@now`, a UTC instant.
 */
const LIVE_NOW = `status IN (${LIVE}) AND COALESCE(unixepoch(expires_at, 'subsec') + ${String(END_GRACE_MS / 1000)}, unixepoch(created_at, 'subsec') + ${String(LIVE_FOR_MS / 1000)}) > unixepoch(@now, 'subsec')`

const rowOf = (row: unknown): ExecutorOrder => ExecutorOrderSchema.parse(row)

export function insertExecutorOrder(db: Db, order: ExecutorOrder): ExecutorOrder {
  const row = ExecutorOrderSchema.parse(order)
  db.prepare(`INSERT INTO executor_orders (${COLUMNS}) VALUES (${VALUES})`).run(row)
  return row
}

export function getExecutorOrder(db: Db, id: string): ExecutorOrder | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM executor_orders WHERE id = ?`).get(id)
  return row === undefined ? null : rowOf(row)
}

/** Whether an id is taken anywhere — a PLACE's or a cancel's — so a new one is never a reuse (spec §3). */
export function execIdTaken(db: Db, id: string): boolean {
  return db.prepare('SELECT 1 FROM executor_orders WHERE id = ? OR cancel_id = ?').get(id, id) !== undefined
}

/** A plan's requests, newest first — the card's status line reads the first. */
export function listOrdersOfPlan(db: Db, planCardId: string): ExecutorOrder[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM executor_orders WHERE plan_card_id = ? ORDER BY unixepoch(created_at, 'subsec') DESC, id DESC`)
    .all(planCardId)
  return rows.map(rowOf)
}

/** The requests of a set of plans, newest first — the day's read of its plans' status lines, one statement. */
export function listOrdersOfPlans(db: Db, planCardIds: readonly string[]): ExecutorOrder[] {
  if (planCardIds.length === 0) return []
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM executor_orders WHERE plan_card_id IN (${planCardIds.map(() => '?').join(', ')}) ORDER BY unixepoch(created_at, 'subsec') DESC, id DESC`)
    .all(...planCardIds)
  return rows.map(rowOf)
}

/**
 * **The account's orders not yet at an end, at any age** — SENT or PLACED, however old (UX-9, D-1013): what an either/or
 * sibling's send is refused by. Age is not an end: an EA that was off may still have the order in MetaTrader (S2).
 */
export function listUnendedOrders(db: Db, accountId: string): ExecutorOrder[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM executor_orders WHERE account_id = ? AND status IN (${LIVE}) ORDER BY unixepoch(created_at, 'subsec'), id`)
    .all(accountId)
  return rows.map(rowOf)
}

/**
 * Whether a request for this plan ever reached the EA's folder — any row but one that ended UNSENT, answered or not
 * (UX-8 A2, D-978): from then on the plan was sent on its trigger, so «تریگر زد» is not taken back.
 */
export function planWasSent(db: Db, planCardId: string): boolean {
  return db.prepare("SELECT 1 FROM executor_orders WHERE plan_card_id = ? AND status <> 'UNSENT'").get(planCardId) !== undefined
}

/** A send whose file could not be written: the row ends UNSENT — no order can exist for it (M3). */
export function markUnsent(db: Db, id: string, at: string): void {
  db.prepare(`UPDATE executor_orders SET status = 'UNSENT', updated_at = ? WHERE id = ? AND status = 'SENT' AND last_ack_n = 0`).run(at, id)
}

/** Every row whose answers may still come — not yet at an end, or a cancel not yet answered. The pass reads their acks. */
export function listAwaitingAnswers(db: Db): ExecutorOrder[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM executor_orders WHERE status IN (${LIVE}) ORDER BY account_id, unixepoch(created_at, 'subsec'), id`)
    .all()
  return rows.map(rowOf)
}

/** The positions the executor's fills opened, of one account — what «از پلن» is matched by (D-704). */
export function listExecutorPositions(db: Db, accountId: string): Set<string> {
  const rows = db
    .prepare('SELECT position_ticket FROM executor_orders WHERE account_id = ? AND position_ticket IS NOT NULL')
    .all(accountId) as { position_ticket: string }[]
  return new Set(rows.map((row) => row.position_ticket))
}

/** How many of the account's orders are live at `now` — while any is, the account's delete is refused (M5). */
export function countLiveOrders(db: Db, accountId: string, now: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM executor_orders WHERE account_id = @accountId AND ${LIVE_NOW}`).get({ accountId, now }) as { n: number }).n
}

/**
 * **The account's ended orders: how many, and when the latest ended** (DEALS-1, D-1048) — any status past SENT and
 * PLACED, UNSENT included: every write that moves an ended row's `updated_at`, which is what S7, the lapse rule and a
 * change of conditions compare a deals read with. The guard reads the deals again after each new end (`EndsMark`).
 */
export function endsMarkOf(db: Db, accountId: string): { readonly count: number; readonly latestMs: number | null } {
  const row = db
    .prepare(`SELECT COUNT(*) AS n, MAX(unixepoch(updated_at, 'subsec')) AS at FROM executor_orders WHERE account_id = ? AND status NOT IN (${LIVE})`)
    .get(accountId) as { n: number; at: number | null }
  return { count: row.n, latestMs: row.at === null ? null : Math.round(row.at * 1000) }
}

/**
 * **The cancel, marked once its file is in place** — onto the rows named, each only if it has no cancel yet. Returns
 * the ids it marked: a row already cancelled is left as it is, which is the once-per-order rule (E-6).
 */
export function markCancelled(db: Db, ids: readonly string[], cancelId: string, reason: CancelReason, at: string): string[] {
  // The cancel's moment is kept with it (0073, UX-9): a plan sent again lists each send and each cancel (his Q3).
  const update = db.prepare('UPDATE executor_orders SET cancel_id = ?, cancel_reason = ?, cancel_at = ?, updated_at = ? WHERE id = ? AND cancel_id IS NULL')
  return db.transaction(() => ids.filter((id) => update.run(cancelId, reason, at, at, id).changes === 1))()
}

/** Whether `n` is the next answer for this row — the reader applies none out of order and none twice. */
export function nextAckOf(order: ExecutorOrder): number {
  return order.last_ack_n + 1
}

/**
 * **One answer, onto its row** — only when it is the next (`last_ack_n = n − 1`) and the row is still live, so a
 * duplicate, a stale read or an answer after an end writes nothing. Returns whether it was applied.
 *
 * **An end keeps its moment and its cause** (0074, UX-10C): the answer's `at_broker`, verbatim — the broker's wall
 * clock, never converted here (data-integrity-reviewer, M6) — in this same UPDATE as the status it ends with, and
 * PRICE when the EA removed it for its level. A `cause=PRICE` on an order that had no level is an EA's mistake: the
 * order is still recorded as removed, and no cause is invented for it (the table refuses one).
 */
export function applyAck(db: Db, id: string, n: number, ack: Ack, at: string): boolean {
  const info = db
    .prepare(
      `UPDATE executor_orders
          SET status = @status, refusal = @refusal, retcode = COALESCE(@retcode, retcode),
              order_ticket = COALESCE(@order_ticket, order_ticket), position_ticket = COALESCE(@position_ticket, position_ticket),
              ended_broker = CASE WHEN @status IN (${LIVE}) THEN NULL ELSE @at_broker END,
              ended_cause = CASE WHEN @status = 'REMOVED' AND @cause = 'PRICE' AND cancel_price IS NOT NULL THEN 'PRICE' END,
              last_ack_n = @n, updated_at = @at
        WHERE id = @id AND last_ack_n = @previous AND status IN (${LIVE})`,
    )
    .run({
      id, n, previous: n - 1, at,
      at_broker: ack.at_broker,
      cause: ack.cause,
      status: ack.status,
      refusal: ack.status === 'REFUSED' ? ack.reason : null,
      retcode: ack.code,
      // The digits as the EA wrote them — a ticket is never read through a float (data-integrity-reviewer's minor note).
      order_ticket: ack.order === null ? null : `ORDER:${ack.order}`,
      position_ticket: ack.status === 'FILLED' && ack.position !== null ? `POSITION:${ack.position}` : null,
    })
  return info.changes === 1
}

/** A cancel the EA refused — kept, so the card can say so and the pass does not write it again. */
export function markCancelRefused(db: Db, cancelId: string, code: CancelRefusalCode, at: string): void {
  if (!(CANCEL_REFUSAL_CODES as readonly string[]).includes(code)) throw new Error(`not a cancel refusal: ${code}`)
  db.prepare('UPDATE executor_orders SET cancel_refusal = ?, updated_at = ? WHERE cancel_id = ? AND cancel_refusal IS NULL').run(code, at, cancelId)
}

/**
 * **The plans the executor placed an order for, holding that order's ticket** (D-708) — for the day sync's facts
 * (`readSyncFacts`) only. A plan's `mt5_ticket` is written once, at its creation (`NEVER_UPDATED`), so the PLACED answer
 * never writes it; the sync reads the ledger's `ORDER:<n>` here instead, as if the plan held it. So the D-359 paths
 * stay exact and stay one: the fill is recorded from this plan (`planForDeal`) and the order is never proposed again as
 * a #plan of its own. Live plans holding no ticket of their own; the newest placed order of each. The card itself is not
 * changed. An executor order's unfilled end no longer closes its plan (UX-9, M3): `listExecutorTickets` keeps every one
 * of them the plan's own.
 */
export function listExecutorTicketedPlans(db: Db, accountId: string): Card[] {
  const rows = db
    .prepare(
      `SELECT ${CARD_COLUMNS},
              (SELECT placed.order_ticket FROM executor_orders AS placed
                WHERE placed.plan_card_id = cards.id AND placed.order_ticket IS NOT NULL
                ORDER BY unixepoch(placed.created_at, 'subsec') DESC, placed.id DESC LIMIT 1) AS executor_ticket
         FROM cards
        WHERE account_id = ? AND mt5_ticket IS NULL AND ${visible('live')} AND executor_ticket IS NOT NULL`,
    )
    .all(accountId) as (Record<string, unknown> & { executor_ticket: string })[]
  return rows.map(({ executor_ticket, ...row }) => ({ ...cardOfRow(row), mt5_ticket: executor_ticket }))
}

/**
 * **Every order ticket the executor placed on this login for this account** — of any plan, a deleted one's too, ended or
 * not (UX-9, D-1013). The sync's "the executor's own": none is ever a #plan of its own or a closure of its plan. Two
 * kept out (data-integrity-reviewer's minors 3, 4): another login's ticket — numbers are per broker server — and one a
 * live card holds as its OWN ticket (a #plan an earlier sync made of it), which keeps that card's closure.
 */
export function listExecutorTickets(db: Db, accountId: string, login: number): string[] {
  const rows = db
    .prepare(
      `SELECT o.order_ticket AS order_ticket FROM executor_orders AS o
        WHERE o.account_id = ? AND o.login = ? AND o.order_ticket IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM cards WHERE cards.account_id = o.account_id AND cards.mt5_ticket = o.order_ticket AND ${visible('live')})
        ORDER BY o.order_ticket`,
    )
    .all(accountId, login) as { order_ticket: string }[]
  return rows.map((row) => row.order_ticket)
}

/** How many order tickets the ledger has learned for this account — a look is made again when it grows (`recording.ts`). */
export function countExecutorTickets(db: Db, accountId: string): number {
  return (db.prepare('SELECT COUNT(order_ticket) AS n FROM executor_orders WHERE account_id = ?').get(accountId) as { n: number }).n
}

/** Every row as a backup holds it — ordered so two backups of one journal are byte-equal. */
export function listAllExecutorOrders(db: Db): ExecutorOrder[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM executor_orders ORDER BY account_id, created_at, id`).all()
  return rows.map(rowOf)
}

/**
 * A row as it was, by a restore — first without the order it replaced (0078): the file's order is no promise that the
 * order replaced comes first (a clock stepped back between two sends), so every row goes in, then each pair
 * (`putBackReplaced`), inside the restore's one transaction (data-integrity-reviewer's M1).
 */
export function putBackExecutorOrder(db: Db, order: ExecutorOrder): void {
  insertExecutorOrder(db, { ...order, replaces: null })
}

/** The order a row replaced, put back once every row of the file is in — the table's trigger judges the pair then. */
export function putBackReplaced(db: Db, order: Pick<ExecutorOrder, 'id' | 'replaces'>): void {
  if (order.replaces === null) return
  db.prepare('UPDATE executor_orders SET replaces = ? WHERE id = ?').run(order.replaces, order.id)
}
