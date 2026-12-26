import { formatRequest, lotsTextOf, priceTextOf, requestFileOf, type PlaceRequest } from '../../shared/executor/protocol.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { hasTwoParts, secondHalfOf } from '../../shared/schemas/plan-parts.ts'
import { insertExecutorOrder, markUnsent } from '../repository/executor-orders.ts'
import { freshId, type CancelDeps } from './cancel.ts'

/**
 * **A two-target plan's send: one judgment, two orders** (PLAN-PARTS-2, D-1238; the plan's §P3). `send()` has judged the plan
 * whole and built the request and the row it would write for one order; here each half takes them with its own id, target, lots
 * and risk, and everything else as it is — two ordinary PLACE requests, so the EA learns nothing new.
 *
 * - **Two rows, one transaction**: both halves are in the ledger or neither is, before any file exists (M3, as one order's).
 * - **Half 1 has the smaller id.** Both files carry one `created_broker`, and the EA takes such files by id
 *   (`HamrahExecutor.mq5`, "oldest first, then by id") — not in the order they were written.
 * - **Half 1's file fails: both rows end UNSENT and there is no second file** — nothing was sent, and the press fails as one
 *   order's does. **Half 2's fails: half 2 alone is UNSENT**; half 1 is on its way and is NOT cancelled, so the send succeeded
 *   in part — reported here, said by the card, one line a half. A half is never sent again alone (S7 holds the whole plan).
 * - **The journal stopped between the two files**: half 2 stays SENT with no file, and the plan stays held — nothing is sent twice.
 *   One order stopped before its file ends the same way (D-1013).
 */
type SendDeps = Pick<CancelDeps, 'db' | 'files' | 'now' | 'randomBytes'>

export interface Half {
  readonly tp: string
  readonly lots: string
  readonly risk_minor: number
}

/** What each half asks for; null when the plan's parts or their risks are not all there — such a plan is never sent. A risk of 0 is known. */
export function halvesOf(plan: Card, scale: number, risks: readonly [number, number] | null): readonly [Half, Half] | null {
  const lots2 = secondHalfOf(plan)
  if (risks === null || lots2 === null || plan.part1_lots_hundredths === null || plan.target_price_scaled === null || plan.target2_price_scaled === null) return null
  return [
    { tp: priceTextOf(plan.target_price_scaled, scale), lots: lotsTextOf(plan.part1_lots_hundredths), risk_minor: risks[0] },
    { tp: priceTextOf(plan.target2_price_scaled, scale), lots: lotsTextOf(lots2), risk_minor: risks[1] },
  ]
}

/** `written` runs in the rows' own transaction, once (the plan's two level lines). Answers half 1's row. */
export function sendHalves(
  deps: SendDeps, whole: { readonly request: PlaceRequest; readonly row: ExecutorOrder }, halves: readonly [Half, Half], written: () => void,
): ExecutorOrder {
  const { request, row } = whole
  const [id1, id2] = idsOf(deps, request)
  const requests = [{ ...request, id: id1, tp: halves[0].tp, lots: halves[0].lots }, { ...request, id: id2, tp: halves[1].tp, lots: halves[1].lots }] as const
  const first = deps.db.transaction(() => {
    const one = insertExecutorOrder(deps.db, { ...row, id: id1, risk_minor: halves[0].risk_minor, part: 1, part_of: null })
    insertExecutorOrder(deps.db, { ...row, id: id2, risk_minor: halves[1].risk_minor, part: 2, part_of: id1 })
    written()
    return one
  })()
  const unsent = (id: string): void => { markUnsent(deps.db, id, deps.now().toISOString()) }
  try {
    deps.files.writeRequest(requestFileOf(request.login, id1), formatRequest(requests[0]))
  } catch (cause: unknown) {
    deps.db.transaction(() => {
      unsent(id1)
      unsent(id2)
    })()
    throw cause
  }
  try {
    deps.files.writeRequest(requestFileOf(request.login, id2), formatRequest(requests[1]))
  } catch (cause: unknown) {
    unsent(id2)
    console.error(cause)
  }
  return first
}

/** Two ids taken nowhere, the smaller first — compared as the EA compares them, character by character. */
function idsOf(deps: SendDeps, { id, login }: PlaceRequest): readonly [string, string] {
  for (;;) {
    const other = freshId(deps, login)
    if (other !== id) return id < other ? [id, other] : [other, id]
  }
}

/**
 * **A change of conditions is not made on a two-target plan** (§P4) — it would cancel one order and send two. Asked by
 * `replaceOrder` and `replacePreview` before anything is written, and by `send()` for a replace's second half: a second target
 * saved inside the replace's wait is not something his press on a one-target order confirmed (R2). An ordinary send never asks.
 */
export function refusedForParts(plan: Card | null): PartsRefused | null {
  return plan !== null && hasTwoParts(plan) ? { refused: 'bad-input', detail: 'this plan has two targets: cancel its orders and send it again to change their conditions — nothing was written' } : null
}

interface PartsRefused {
  readonly refused: 'bad-input'
  readonly detail: string
}

/** The same, for an order that is one half — whatever its plan says now. */
export const HALF_REFUSED: PartsRefused = { refused: 'bad-input', detail: 'this order is one half of a two-target send: cancel both and send the plan again to change their conditions — nothing was written' }
