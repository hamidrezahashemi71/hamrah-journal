import { isLastRefusal } from '../../../shared/executor/cancel-retry.ts'
import { HEARTBEAT_FRESH_MS } from '../../../shared/executor/send-gates.ts'
import { CANCEL_ANSWER_MS, cancelStateOf, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'

/**
 * **What the plan's primary watches while a cancel waits** (EXEC-CANCEL-1, D-1089) — pure; `useCancelWatch` is the clock
 * and the reads. The face cannot hang off the status line alone: a folded or «فشرده» card unmounts its body, and with it
 * the line's 5-s poll (D-210), while the header's primary is drawn in every density.
 *
 * - **One deadline**: an open cancel's moment plus `CANCEL_ANSWER_MS` — the watch reads the plan's orders once then, and
 *   at no other time (scope-warden's cut 4: no poll of its own, nothing while SENT).
 * - **A refusal is said once**, when the same mount sees the newest order's cancel go from unanswered to refused; a mount, a
 *   reload or a day switch takes what it finds as its baseline — never a toast on a re-read (law 2: the line says it).
 *   **Only the last of a chain** (EXEC-CANCEL-2, D-1100): `isLastRefusal`, the server window's own rule — his, a code no try
 *   can change, the journal's last try; a journal refusal with a try to come is said by the line alone.
 * - **No answer is said once**, at the deadline's read, for **his own** cancel only (E-6's removals stay silent, his ruling
 *   of 2026-10-23 — their face simply opens), and only when the mount was there at the deadline.
 * - **Never for an order the replace dialog is waiting on** — its own line speaks for its cancel (D-818).
 */
export interface WatchedCancel {
  readonly orderId: string
  readonly status: ExecutorOrder['status']
  readonly cancelId: string | null
  readonly refused: boolean
  /** Its refusal is the last of its chain (`isLastRefusal`) — the one the window and the toast say. */
  readonly last: boolean
}

/**
 * What the header's face reads of the newest order (`primaryFaceOf`) — a change in any of it re-reads the day: the status
 * line's poll and the deadline's read both ask it. A cancel's refusal too, which opens the face at once — and a settlement's
 * moment (EXEC-SENT-1), which changes what the order is: not placed, found, turned up.
 */
export const faceKeyOf = (order: ExecutorOrder | null): string =>
  (order === null ? '' : `${order.id} ${order.status} ${order.cancel_id ?? ''} ${order.cancel_refusal ?? ''} ${order.settled_at ?? ''}`)

export const watchedOf = (order: ExecutorOrder | null): WatchedCancel | null =>
  order === null ? null : { orderId: order.id, status: order.status, cancelId: order.cancel_id, refused: order.cancel_refusal !== null, last: isLastRefusal(order) }

/** When an open cancel stops being open — null for anything else (no cancel, refused, a pre-0073 one, not placed). */
export function deadlineOf(order: ExecutorOrder | null): number | null {
  if (order?.status !== 'PLACED' || order.cancel_id === null || order.cancel_refusal !== null || order.cancel_at === null) return null
  return Date.parse(order.cancel_at) + CANCEL_ANSWER_MS
}

/**
 * Whether this render is the moment a refusal of the newest order's cancel became known: placed, refused now — the last
 * of its chain — and not refused at the render before; `undefined` before means this is the mount, the baseline.
 */
export function refusedNow(previous: WatchedCancel | null | undefined, current: WatchedCancel | null, replacing: ReadonlySet<string>): boolean {
  if (previous === undefined || current === null || current.cancelId === null || !current.refused || !current.last || current.status !== 'PLACED') return false
  if (replacing.has(current.orderId)) return false
  return !(previous !== null && previous.cancelId === current.cancelId && previous.refused)
}

/** At the deadline's read: his own cancel, still placed and still unanswered — the one case the no-answer toast is for. */
export function unansweredAt(order: ExecutorOrder | null, nowMs: number, replacing: ReadonlySet<string>): boolean {
  return order?.status === 'PLACED' && order.cancel_reason === 'OWNER' && order.cancel_at !== null
    && cancelStateOf(order, nowMs) === 'unanswered' && !replacing.has(order.id)
}

/** Why MetaTrader may not have answered, as far as the journal can see it: the executor's heartbeat, or none. */
export function whyOf(heartbeat: { readonly age_ms: number } | null): 'off' | 'silent' {
  return heartbeat === null || heartbeat.age_ms > HEARTBEAT_FRESH_MS ? 'off' : 'silent'
}
