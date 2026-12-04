import { brokerStampIso } from '../../shared/broker-clock.ts'
import { brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { ackFileOf, execIdOf, formatRequest, requestFileOf, type CancelReason, type ExecRequest } from '../../shared/executor/protocol.ts'
import type { JournalReason } from '../../shared/executor/cancel-retry.ts'
import { cancelStateOf, isLiveAt, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { journalTakeHolds, markCancelled, replaceSpentCancel, spentCancelHolds, takeForJournal } from '../repository/executor-cancels.ts'
import { execIdTaken } from '../repository/executor-orders.ts'
import type { ExecFiles } from './exec-files.ts'
import type { ExecutorTokenStore } from './token-store.ts'

/**
 * **The cancel half of the executor** (EXEC-1 items 4–5; EXEC-CANCEL-1, D-1087) — moved out of `service.ts` whole when
 * his second press would have taken it past the ~250-line rule. The journal's side only: it writes ONE request file and
 * marks the ledger; the EA removes the order, from the file, after its own checks.
 *
 * **Reached through the service's door**: `service.ts` re-exports this half, so the routes (core) keep the one edge they
 * have into the executor (`pnpm imports`, D-1054), and this file imports nothing of the service — it declares the little
 * it reads (`CancelDeps`, `ExecutorDeps` narrowed), so no cycle forms.
 */
export interface CancelDeps {
  readonly db: Db
  readonly files: ExecFiles
  readonly token: ExecutorTokenStore
  readonly now: () => Date
  readonly randomBytes: (size: number) => Uint8Array
  readonly report?: (cause: unknown) => void
}

/** His press refused, nothing written — one of the service's `Refused`. */
interface NotLive {
  readonly refused: 'not-live'
}

/**
 * A new id, taken nowhere — not in the ledger, not as a request already in the folder, not as an answer already there
 * (spec §3: never reused). The folder is the only keeper of a cancel his second press put aside (D-1087), and a stale
 * answer under the id would be read as the new request's (data-integrity-reviewer's note on 0083). A send's id too.
 */
export function freshId(deps: Pick<CancelDeps, 'db' | 'files' | 'randomBytes'>, login: number): string {
  for (;;) {
    const id = execIdOf(deps.randomBytes(8))
    if (!execIdTaken(deps.db, id) && !deps.files.has(requestFileOf(login, id)) && !deps.files.has(ackFileOf(login, id, 1))) return id
  }
}

/**
 * **A cancel not written because the account's broker clock was never measured** (D-1146) — it names the orders it was
 * for, so the pass can say it once per order while that lasts, not on every tick; nothing was written.
 */
export class NoBrokerClock extends Error {
  readonly orderIds: readonly string[]
  constructor(orderIds: readonly string[]) {
    super(`[executor] the broker’s clock is not known: the cancel of ${orderIds.join(', ')} was not written`)
    this.orderIds = orderIds
  }
}

/**
 * A CANCEL or CANCEL_ALL file in place, for the account's login; its id. Throws, writing nothing, with no token or clock —
 * `NoBrokerClock` for the clock, naming `orderIds`, the orders the file was for.
 */
function writeCancelFile(deps: CancelDeps, accountId: string, login: number, target: string | null, reason: CancelReason, instant: Date, orderIds: readonly string[]): string {
  const token = deps.token.read()
  if (token === null) throw new Error('[executor] no token is set: the cancel was not written')
  // The account's measured clock, not the guard's last judging: «لغو سفارش» must work while the guard is not reading.
  const offset = clockBasis(listOffsetsFor(deps.db, accountId, login), null)?.storedFrom?.offset_minutes
  if (offset === undefined) throw new NoBrokerClock(orderIds)
  const created = brokerStampIso(brokerNowUnix(instant, offset))
  const id = freshId(deps, login)
  const request: ExecRequest = target === null
    ? { op: 'CANCEL_ALL', id, login, created_broker: created, token, reason }
    : { op: 'CANCEL', id, target, login, created_broker: created, token, reason }
  deps.files.writeRequest(requestFileOf(login, id), formatRequest(request))
  return id
}

/**
 * **A cancel, written, then marked** (scope-warden's condition 7): the file first, and only once it is in place are
 * the rows marked — so a write that fails leaves the orders unmarked and the next tick tries again, never an order
 * still live in MetaTrader that the journal thinks it already asked to remove. One CANCEL names its order; a
 * CANCEL_ALL removes every order of the EA's own magic and `H#` tag. Returns the ids it marked.
 *
 * **Only a PLACED order is cancelled** (data-integrity-reviewer, M2): the EA may take its files in any order, so a cancel
 * written while the order is still SENT could be handled before its PLACE and the order then placed after it — live
 * under a red gate, shown as removed. A SENT order is left for the tick after its PLACED answer, which cancels it then.
 * **An order holding any cancel is skipped** — the journal's own first cancel is written once per order. A refused one
 * of its own is tried again only by `retryJournalCancel` (EXEC-CANCEL-2, D-1100), never by this; an unanswered one never.
 */
export function writeCancel(
  deps: CancelDeps, login: number, orders: readonly ExecutorOrder[], reason: CancelReason, target: 'one' | 'all', windowed: 'windowed' | 'any-age' = 'windowed',
): string[] {
  const instant = deps.now()
  // His own cancel and a closed plan's reach an order of any age (UX-10C, M7): one whose end never came may still be in
  // MetaTrader, and a cancel for one already gone is answered REMOVED on its own id — harmless. E-6 keeps the window.
  const pending = orders.filter((order) => order.status === 'PLACED' && order.cancel_id === null && (windowed === 'any-age' || isLiveAt(order, instant.getTime())))
  const first = pending[0]
  if (first === undefined) return []
  const ids = target === 'one' ? [first.id] : pending.map((order) => order.id)
  const id = writeCancelFile(deps, first.account_id, login, target === 'one' ? first.id : null, reason, instant, ids)
  return markCancelled(deps.db, ids, id, reason, instant.toISOString())
}

/**
 * **«لغو سفارش»: his own cancel of a placed order** — refused (nothing written) when the order is not PLACED (a SENT order
 * may not be in MetaTrader yet — M2; the button appears with its PLACED answer), or while its cancel is **open**: written,
 * unanswered, inside `CANCEL_ANSWER_MS` — one open cancel per order.
 *
 * **Once that cancel is spent** — refused by the EA, or unanswered past the bound (EXEC-CANCEL-1, D-1087) — he may press
 * again, and the press is **a new CANCEL with a fresh id**, never the spent one re-offered (a request id is once-only: the
 * EA's processed list, `writeRequest`'s refusal of an existing name). The swap's own predicate is judged first, as a
 * read; only if it holds is the file written; then the swap, conditional on exactly that spent id. All one synchronous
 * step — nothing awaited, so the loop's pass and the routes cannot interleave (as `send`). A swap that changes nothing
 * is reported and refused; its file can only remove its own order, and is answered REMOVED on its own id.
 */
export function cancelByOwner(deps: CancelDeps, order: ExecutorOrder): string[] | NotLive {
  if (order.status !== 'PLACED') return { refused: 'not-live' }
  const instant = deps.now()
  const state = cancelStateOf(order, instant.getTime())
  if (state === 'none') return writeCancel(deps, order.login, [order], 'OWNER', 'one', 'any-age')
  if (state === 'open' || order.cancel_id === null) return { refused: 'not-live' }
  const spent = { orderId: order.id, spentId: order.cancel_id, atMs: instant.getTime() }
  if (!spentCancelHolds(deps.db, spent)) return { refused: 'not-live' }
  const id = writeCancelFile(deps, order.account_id, order.login, order.id, 'OWNER', instant, [order.id])
  if (replaceSpentCancel(deps.db, { ...spent, newId: id, at: instant.toISOString() })) return [order.id]
  const report = deps.report ?? console.error
  report(new Error(`[executor] the second cancel ${id} of ${order.id} was written, but its row was not swapped`))
  return { refused: 'not-live' }
}

/**
 * **The journal's own refused cancel, tried again** (EXEC-CANCEL-2, D-1100) — the shape of his second press (D-1087), one
 * synchronous step, nothing awaited, so the routes and the pass cannot interleave: the swap's own predicate first, as a read
 * (`journalTakeHolds` — the spent id, reason, try and moment, the wait passed, the next try's number); only if it holds,
 * the file — a new CANCEL with a fresh id **naming the one order**, also when the refused one was a CANCEL_ALL; then the
 * conditional swap. `reason` is the one that holds now (Q2 = A), which may differ from the spent one's. A swap that changes
 * nothing is reported; its file can only remove its own order. Returns whether the row took the try.
 */
export function retryJournalCancel(deps: CancelDeps, order: ExecutorOrder, due: { readonly tryNo: number; readonly afterMs: number }, reason: JournalReason): boolean {
  if (order.status !== 'PLACED' || order.cancel_id === null || order.cancel_reason === null || order.cancel_reason === 'OWNER') return false
  const instant = deps.now()
  const at = instant.toISOString()
  // One instant for the judging and the writing (the reviewer's note 1 on 0085): the next wait is measured from `at`.
  const take = { orderId: order.id, spentId: order.cancel_id, spentReason: order.cancel_reason, spentTry: order.cancel_try, afterMs: due.afterMs, atMs: Date.parse(at), tryNo: due.tryNo, reason }
  if (!journalTakeHolds(deps.db, take)) return false
  const id = writeCancelFile(deps, order.account_id, order.login, order.id, reason, instant, [order.id])
  if (takeForJournal(deps.db, { ...take, newId: id, at })) return true
  const report = deps.report ?? console.error
  report(new Error(`[executor] the journal's try ${String(due.tryNo)} ${id} of ${order.id} was written, but its row was not swapped`))
  return false
}
