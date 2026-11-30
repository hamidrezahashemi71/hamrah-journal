import { END_GRACE_MS, LIVE_FOR_MS, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { ExecutorSettlementSchema, type ExecutorSettlement } from '../../shared/schemas/executor-settlement.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { COLUMNS, rowOf } from './executor-orders.ts'

/**
 * **The ledger's settlements — all their SQL** (`executor_settlements` and the three columns of 0086; EXEC-SENT-1, D-1102),
 * beside `executor-orders.ts` (which gained only its `COLUMN_LIST`) and `executor-cancels.ts`. It imports nothing of the
 * executor's own folder: the definite refusals and every rule arrive as plain arguments (scope-warden's condition 4).
 * The journal's writes are called by its settle pass (`server/executor/settle-pass.ts`, D-1104), his word by `settle-owner.ts` (D-1105).
 *
 * - **Each write is one synchronous transaction** (scope-warden's condition 1): the row's state read, its swap
 *   `UPDATE … WHERE <exact prior state>`, and — if and only if that changed one row — one plain `INSERT` of the decision
 *   (never `OR REPLACE`: 0086 refuses it). A swap that changes no row did nothing and is not an error. A CHECK that
 *   refuses the decision (a clock stepped back) rolls the swap back with it.
 * - **Status is the truth**: a found row becomes what MetaTrader shows, so every reader of the ledger is right unchanged.
 * - **No ticket twice** on one account and login: a found swap refuses a ticket another row holds (`NOT EXISTS`).
 * - Instants arrive as arguments — this layer has no clock.
 */
type Settler = NonNullable<ExecutorOrder['settled_by']>
type Doubt = NonNullable<ExecutorOrder['doubt']>

/** The row's state a verdict was judged on: the swap writes only onto exactly this. */
interface Judged {
  readonly id: string
  /** The answer the row's state came from — its `last_ack_n`: an EA answer applied since changes nothing (R1). */
  readonly n: number
  /** When it was decided (UTC), and when the read it judged was asked — the journal's, and the one his «هست» was found in;
   * null for his «نیست», which no read justifies. */
  readonly at: string
  readonly readAt: string | null
}

/**
 * **What MetaTrader showed of the order, in the shapes a decision may hold** (`executor_settlement_shape`): a fill names its
 * position and its moment, an expiry or a removal its moment, a placed order neither — typed, so no caller can build the
 * one the table would refuse and roll back every tick (data-integrity-reviewer's note 3 on this commit's diff).
 */
export type FoundOrder =
  | { readonly status: 'PLACED'; readonly position: null; readonly endedBroker: null }
  | { readonly status: 'FILLED'; readonly position: string; readonly endedBroker: string }
  | { readonly status: 'EXPIRED' | 'REMOVED'; readonly position: null; readonly endedBroker: string }

/** A doubt the journal or he found in MetaTrader (V3–V6, or his «در متاتریدر هست»). */
export type FoundWrite = Judged & FoundOrder & {
  readonly from: Doubt
  readonly by: Settler
  readonly ticket: string
  /** The retcodes that refuse an order for certain (`DEFINITE_REFUSALS`): a SEND_FAILED of one is no doubt. */
  readonly definite: readonly number[]
}

/** A doubt decided not placed (V9, or his «در متاتریدر نیست»). */
export interface NotPlacedWrite extends Judged {
  readonly from: Doubt
  readonly by: Settler
  readonly definite: readonly number[]
}

/** A not-placed row whose mark a later read shows: turned over, by the journal — onto exactly the decision it saw. */
export type OverturnWrite = Judged & FoundOrder & {
  /** The journal names the read it judged (`executor_settlement_shape`). */
  readonly readAt: string
  readonly was: { readonly by: Settler; readonly at: string }
  readonly ticket: string
}

/** An adopted order (found PLACED) whose end a read shows — the EA does not track it, so the journal follows it. */
export type EndWrite = Judged & Exclude<FoundOrder, { readonly status: 'PLACED' }> & {
  readonly readAt: string
  readonly ticket: string
}

/** `outcomeUnknown`'s twin, the definite list bound as JSON (`unlinked-fills.ts` holds the same rule for his count). */
const UNCLEAR = "(refusal = 'DUPLICATE_ID' OR (refusal = 'SEND_FAILED' AND (retcode IS NULL OR retcode NOT IN (SELECT value FROM json_each(@definite)))))"
const A_DOUBT = `status = 'REFUSED' AND settled_by IS NULL AND doubt IS NULL AND refusal = @from AND last_ack_n = @n AND ${UNCLEAR}`
/** No other row of this account and login holds the ticket — numbers are per broker server (`listExecutorTickets`). */
const TICKET_FREE = `NOT EXISTS (SELECT 1 FROM executor_orders AS other WHERE other.account_id = executor_orders.account_id
  AND other.login = executor_orders.login AND other.order_ticket = @ticket AND other.id <> executor_orders.id)`
const FOUND_SETS = 'status = @status, refusal = NULL, order_ticket = @ticket, position_ticket = @position, ended_broker = @endedBroker'

const INSERT_DECISION = `INSERT INTO executor_settlements (order_id, seq, decided_by, verdict, order_ticket, position_ticket, ended_broker,
    decided_at, read_at, prior_status, prior_refusal, prior_retcode, prior_ended_broker)
  VALUES (@id, (SELECT COALESCE(MAX(seq), 0) + 1 FROM executor_settlements WHERE order_id = @id), @by, @verdict, @ticket, @position,
    @endedBroker, @at, @readAt, @priorStatus, @priorRefusal, @priorRetcode, @priorEnded)`

interface Prior { status: string; refusal: string | null; retcode: number | null; ended_broker: string | null }
interface Decision { by: Settler; verdict: ExecutorSettlement['verdict']; ticket: string | null; position: string | null; endedBroker: string | null }

/** The one shape of every write: read the row, swap it, and only if one row changed, keep the decision beside it. */
function swapAndKeep(db: Db, judged: Judged, swap: string, params: Record<string, unknown>, decision: Decision): boolean {
  return db.transaction((): boolean => {
    const prior = db.prepare('SELECT status, refusal, retcode, ended_broker FROM executor_orders WHERE id = ?').get(judged.id) as Prior | undefined
    if (prior === undefined || db.prepare(swap).run({ ...params, id: judged.id, n: judged.n, at: judged.at }).changes !== 1) return false
    db.prepare(INSERT_DECISION).run({
      id: judged.id, at: judged.at, readAt: judged.readAt, ...decision,
      priorStatus: prior.status, priorRefusal: prior.refusal, priorRetcode: prior.retcode, priorEnded: prior.ended_broker,
    })
    return true
  })()
}

export function settleFound(db: Db, write: FoundWrite): boolean {
  return swapAndKeep(db, write,
    `UPDATE executor_orders SET ${FOUND_SETS}, doubt = refusal, settled_by = @by, settled_at = @at, updated_at = @at
      WHERE id = @id AND ${A_DOUBT} AND ${TICKET_FREE}`,
    { from: write.from, definite: JSON.stringify(write.definite), status: write.status, ticket: write.ticket, position: write.position, endedBroker: write.endedBroker, by: write.by },
    { by: write.by, verdict: write.status, ticket: write.ticket, position: write.position, endedBroker: write.endedBroker })
}

export function settleNotPlaced(db: Db, write: NotPlacedWrite): boolean {
  return swapAndKeep(db, write,
    `UPDATE executor_orders SET doubt = refusal, settled_by = @by, settled_at = @at, updated_at = @at WHERE id = @id AND ${A_DOUBT}`,
    { from: write.from, definite: JSON.stringify(write.definite), by: write.by },
    { by: write.by, verdict: 'NOT_PLACED', ticket: null, position: null, endedBroker: null })
}

export function overturn(db: Db, write: OverturnWrite): boolean {
  return swapAndKeep(db, write,
    `UPDATE executor_orders SET ${FOUND_SETS}, settled_by = 'JOURNAL', settled_at = @at, updated_at = @at
      WHERE id = @id AND status = 'REFUSED' AND doubt IS NOT NULL AND settled_by IS @wasBy AND settled_at IS @wasAt AND last_ack_n = @n AND ${TICKET_FREE}`,
    { wasBy: write.was.by, wasAt: write.was.at, status: write.status, ticket: write.ticket, position: write.position, endedBroker: write.endedBroker },
    { by: 'JOURNAL', verdict: write.status, ticket: write.ticket, position: write.position, endedBroker: write.endedBroker })
}

export function followEnd(db: Db, write: EndWrite): boolean {
  return swapAndKeep(db, write,
    `UPDATE executor_orders SET status = @status, position_ticket = COALESCE(@position, position_ticket), ended_broker = @endedBroker,
            settled_by = 'JOURNAL', settled_at = @at, updated_at = @at
      WHERE id = @id AND status = 'PLACED' AND doubt IS NOT NULL AND order_ticket = @ticket AND last_ack_n = @n`,
    { status: write.status, ticket: write.ticket, position: write.position, endedBroker: write.endedBroker },
    { by: 'JOURNAL', verdict: write.status, ticket: write.ticket, position: write.position, endedBroker: write.endedBroker })
}

/**
 * **The rows the settle pass looks at, of one account** — oldest first: every unsettled doubt (at any age: an orphan on a
 * DAY or GTC symbol outlives any window), every row settled not placed (its mark is looked for in every read), and every
 * adopted order still PLACED (followed to its end by its ticket).
 */
export function listSettleRows(db: Db, accountId: string, definite: readonly number[]): ExecutorOrder[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM executor_orders WHERE account_id = @accountId
                AND ((status = 'REFUSED' AND settled_by IS NULL AND ${UNCLEAR}) OR (status IN ('REFUSED', 'PLACED') AND doubt IS NOT NULL))
              ORDER BY unixepoch(created_at, 'subsec'), id`)
    .all({ accountId, definite: JSON.stringify(definite) })
  return rows.map(rowOf)
}

/**
 * **The reference of another live card of the account that holds this order as its own ticket** — a #plan a day sync made
 * of it (V7; data-integrity-reviewer's M5): that card is settled first, never two claimants. `but` is the order's own plan.
 */
export function cardHolding(db: Db, held: { readonly accountId: string; readonly ticket: string; readonly but: string | null }): string | null {
  const row = db
    .prepare(`SELECT COALESCE(ref, id) AS ref FROM cards WHERE account_id = @accountId AND mt5_ticket = @ticket AND id IS NOT @but AND ${visible('live')} ORDER BY id LIMIT 1`)
    .get(held) as { ref: string } | undefined
  return row?.ref ?? null
}

/** An unsettled doubt inside the window its order could be live at all — `LIVE_NOW`'s window, for REFUSED rows. Bound `now`. */
const DOUBT_IN_LIFE = `status = 'REFUSED' AND settled_by IS NULL AND ${UNCLEAR}
  AND COALESCE(unixepoch(expires_at, 'subsec') + ${String(END_GRACE_MS / 1000)}, unixepoch(created_at, 'subsec') + ${String(LIVE_FOR_MS / 1000)}) > unixepoch(@now, 'subsec')`

/** The account's unsettled doubts inside that window — what its delete counts with its live orders (§2.6, rule 6). */
export function countDoubtsInLife(db: Db, accountId: string, now: string, definite: readonly number[]): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM executor_orders WHERE account_id = @accountId AND ${DOUBT_IN_LIFE}`)
    .get({ accountId, now, definite: JSON.stringify(definite) }) as { n: number }).n
}

/** Their ids, of every account — the rows a restore must not forget (`refuseLosingLiveOrders`). */
export function listDoubtsInLife(db: Db, now: string, definite: readonly number[]): string[] {
  const rows = db.prepare(`SELECT id FROM executor_orders WHERE ${DOUBT_IN_LIFE} ORDER BY id`).all({ now, definite: JSON.stringify(definite) }) as { id: string }[]
  return rows.map((row) => row.id)
}

/** How many decisions the account's doubts have had — append-only, so it never falls while the account stands (`endsOf`). */
export function countDecisions(db: Db, accountId: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM executor_settlements AS s JOIN executor_orders AS o ON o.id = s.order_id WHERE o.account_id = ?').get(accountId) as { n: number }).n
}

/** Every decision as a backup holds it — ordered so two backups of one journal are byte-equal. */
export function listAllSettlements(db: Db): ExecutorSettlement[] {
  const rows: unknown[] = db.prepare(`SELECT order_id, seq, decided_by, verdict, order_ticket, position_ticket, ended_broker, decided_at, read_at,
      prior_status, prior_refusal, prior_retcode, prior_ended_broker FROM executor_settlements ORDER BY order_id, seq`).all()
  return rows.map((row) => ExecutorSettlementSchema.parse(row))
}

/** A decision as it was, by a restore — inserted plain, after every order of the file is in (its FK). */
export function putBackSettlement(db: Db, row: ExecutorSettlement): void {
  const parsed = ExecutorSettlementSchema.parse(row)
  db.prepare(`INSERT INTO executor_settlements (order_id, seq, decided_by, verdict, order_ticket, position_ticket, ended_broker, decided_at,
      read_at, prior_status, prior_refusal, prior_retcode, prior_ended_broker)
    VALUES (@order_id, @seq, @decided_by, @verdict, @order_ticket, @position_ticket, @ended_broker, @decided_at, @read_at, @prior_status,
      @prior_refusal, @prior_retcode, @prior_ended_broker)`).run(parsed)
}
