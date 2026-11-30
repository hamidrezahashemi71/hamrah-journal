import { brokerUnixOfStamp } from '../../shared/broker-clock.ts'
import { requestFileOf } from '../../shared/executor/protocol.ts'
import { parseRequest } from '../../shared/executor/protocol-read.ts'
import type { DoubtLook, OwnOrders } from '../../shared/executor/plan-orders.ts'
import { commentOf, settleVerdictOf, type SettleFacts, type SettleRead, type SettleRequest } from '../../shared/executor/settle.ts'
import { parseDecimalToScaled } from '../../shared/price.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { cardHolding } from '../repository/executor-settles.ts'
import type { ExecFiles } from './exec-files.ts'
import { heartbeatOf } from './send-conditions.ts'

/**
 * **What a settlement is judged on, gathered** (EXEC-SENT-1) — the read, the request's own numbers, the EA's magic and the
 * cards that hold an order as theirs: one gathering for the journal's step (`settle-pass.ts`, D-1104) and his word
 * (`settle-owner.ts`, D-1105), so the two can never judge on different facts. It decides nothing and writes nothing; the rules
 * are `shared/executor/settle.ts`'s. It imports nothing of the service (no cycle forms): it declares the little it reads.
 */
interface FactsDeps {
  readonly db: Db
  readonly files: ExecFiles
}

/** The judging's deals read as the settle rules take it (EXEC-SENT-1): its moment, its orders, its deals. Null with no read. */
export function settleReadOf(judged: Pick<JudgedDay, 'deals' | 'dealsAtMs' | 'ordersRead'> | null): SettleRead | null {
  return judged === null || judged.dealsAtMs === null ? null : { atMs: judged.dealsAtMs, orders: judged.ordersRead ?? null, deals: judged.deals }
}

/** The request's own numbers from its file; null — and so never a "not placed" — when it is gone or is not this PLACE. */
export function settleRequestOf({ files }: Pick<FactsDeps, 'files'>, row: Pick<ExecutorOrder, 'id' | 'login'>): SettleRequest | null {
  const text = files.read(requestFileOf(row.login, row.id))
  const request = text === null ? null : parseRequest(text)
  if (request?.op !== 'PLACE' || request.id !== row.id) return null
  return { symbol: request.symbol, side: request.side, lotsHundredths: parseDecimalToScaled(request.lots, 100, 'volume'), createdBrokerUnix: brokerUnixOfStamp(request.created_broker) }
}

/**
 * The rules' facts for this row on this read: every order with its mark — and the one he typed, when he typed one — with the
 * card that holds it as its own ticket (V7; his «در متاتریدر هست» is refused on it too).
 */
export function settleFactsOf(deps: FactsDeps, row: ExecutorOrder, read: SettleRead | null, instant: Date, request: SettleRequest | null, typed: string | null = null): SettleFacts {
  const named = (read?.orders?.orders ?? []).filter((order) => order.comment === commentOf(row.id)).map(({ ticket }) => ticket)
  const held = [...named, ...(typed === null ? [] : [typed])].flatMap((ticket): (readonly [string, string])[] => {
    const card = cardHolding(deps.db, { accountId: row.account_id, ticket, but: row.plan_card_id })
    return card === null ? [] : [[ticket, card]]
  })
  return { magic: heartbeatOf(deps.files, row.login, instant)?.beat.magic ?? null, request, heldElsewhere: new Map(held) }
}

/** What the journal's look for this doubt has found so far (D-1106): its latest read since, and the card that holds the order (V7). */
function doubtLookOf(deps: FactsDeps, row: ExecutorOrder, judged: JudgedDay | null, instant: Date): DoubtLook {
  const read = settleReadOf(judged)
  const verdict = settleVerdictOf(row, read, settleFactsOf(deps, row, read, instant, null))
  return {
    read_at: read === null || (verdict.verdict === 'none' && verdict.why === 'unread') ? null : new Date(read.atMs).toISOString(),
    held: verdict.verdict === 'held' ? { order: verdict.ticket.replace(/^ORDER:/u, ''), card: verdict.card } : null,
  }
}

/** S7's reason with its words' facts — the verdict is the rule's alone (`ownOrdersOfJudged`), and nothing here can change it. */
export function withLook(deps: FactsDeps, own: OwnOrders, orders: readonly ExecutorOrder[], judged: JudgedDay | null, instant: Date): OwnOrders {
  const { reason } = own
  const doubt = reason.key === 'plan-unknown' ? orders.find((one) => one.id === reason.order) : undefined
  return reason.key !== 'plan-unknown' || doubt === undefined ? own : { ...own, reason: { ...reason, look: doubtLookOf(deps, doubt, judged, instant) } }
}
