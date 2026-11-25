import type { ExecutorOrder } from '../schemas/executor-order.ts'
import type { CancelReason, CancelRefusalCode } from './protocol.ts'

/**
 * **The journal tries its own refused cancel again — a few times, spaced; it says so once, when it gives up** (EXEC-CANCEL-2,
 * D-1100; the owner's acceptance of 2026-11-23 18:10 and his answers of 2026-11-24 15:10). The rules only — pure, no clock, no
 * row read: the pass (`server/executor/pass.ts`) writes the tries in its tick, the page reads which try a row's cancel is.
 *
 * - **Only the journal's own cancels** — a closed plan's (`PLAN_CLOSED`) and E-6's: his press is never tried again (his
 *   ruling with EXEC-CANCEL-1), nor the change of his conditions (OWNER on the wire).
 * - **Only on a refusal, never on silence**: a cancel MetaTrader has not answered is never written again. The EA answers a
 *   cancel it read late — STALE — when it is back, and that answer is the signal to try.
 * - **Every refusal is tried again, but two kinds** (`retryVerdictOf`): one only his hand or the broker can clear, and one
 *   that is the journal's own defect. A new CANCEL names one order and can remove only that order — one already gone is
 *   answered REMOVED on its own id — so another try is harmless, and the budget bounds it.
 */

/** A reason the journal itself removes an order for — a closed plan's, or E-6's; never his (OWNER). */
export type JournalReason = Exclude<CancelReason, 'OWNER'>

/** The journal's tries in all to remove one order: its first cancel and three more (Q1 = A). Migration 0085's ceiling. */
export const CANCEL_TRIES = 4

/**
 * The wait after try k's writing before try k + 1 — 15 s, 30 s, 60 s: tries at about +15, +45 and +105 s from the first.
 * From his terminal's 553 daytime connection drops since 2026-08-09: 85.7 % back within 15 s, 91.5 % within 45 s, 94.2 %
 * within 105 s. Measured from the try's own writing (`cancel_at`), so it holds across a restart; the tick is 5 s.
 */
export const CANCEL_RETRY_AFTER_MS = [15_000, 30_000, 60_000] as const

/**
 * The refusals no try can change: the executor switched off or KILL (it then removes its orders itself), his token, another
 * account open in MetaTrader — his hand; a damaged file or a repeated id — the journal's own defect, which a second file
 * would only repeat. STALE is not here: it is the EA back after it was away.
 */
export const FINAL_REFUSALS = ['DISABLED', 'BAD_TOKEN', 'WRONG_LOGIN', 'BAD_FILE', 'DUPLICATE_ID'] as const satisfies readonly CancelRefusalCode[]

/**
 * MetaTrader's codes with a SEND_FAILED that only he or the broker can clear: 10017 trading disabled on the account, 10026
 * the broker's own switch, 10027 «Algo Trading» off, 10032 only for a live account, 10035 the order type not allowed. Every
 * other code — 10031 no connection, the timeouts, a frozen or changed order, the server's generic refusals, an unknown code,
 * no code at all — is tried again.
 */
export const FINAL_RETCODES = [10_017, 10_026, 10_027, 10_032, 10_035] as const

export type RetryVerdict = 'retry' | 'final'

/** Whether a refusal is worth another try — judged on the row's KEPT code (0083's `keptRetcodeOf`), as the page judges it. */
export function retryVerdictOf(code: CancelRefusalCode, retcode: number | null): RetryVerdict {
  if ((FINAL_REFUSALS as readonly CancelRefusalCode[]).includes(code)) return 'final'
  return code === 'SEND_FAILED' && retcode !== null && (FINAL_RETCODES as readonly number[]).includes(retcode) ? 'final' : 'retry'
}

/** What the rules read of a row. */
export type RetryRow = Pick<ExecutorOrder, 'status' | 'cancel_id' | 'cancel_reason' | 'cancel_refusal' | 'cancel_retcode' | 'cancel_at' | 'cancel_try'>

/**
 * **Where a row's cancel stands for the journal's next try** — `none`: no cancel, or the order not placed (M2: never a SENT
 * one); `his`: his own (never tried again); `open`: written and unanswered, at any age (never on silence); `final`: refused
 * with a code no try can change — or a cancel from before 0073 with no moment to space a try from; `exhausted`: its last try
 * refused; `waiting` / `due`: try `tryNo` comes at `dueAtMs`, written `afterMs` after the refused one. Placed **at any age**:
 * no life window — an order still PLACED past it is one whose end was never reported, and may still be at the broker.
 */
export type JournalRetry =
  | { readonly step: 'none' | 'his' | 'open' | 'final' | 'exhausted' }
  | { readonly step: 'waiting'; readonly tryNo: number; readonly dueAtMs: number }
  | { readonly step: 'due'; readonly tryNo: number; readonly afterMs: number }

/** Which try a row's cancel is — its own count from the second on (0085); the first cancel keeps none. */
export const tryOf = (order: Pick<ExecutorOrder, 'cancel_try'>): number => order.cancel_try ?? 1

/** A refused cancel that ends the chain: his, a final code (or no moment), or the last try. Null: a try may follow. */
function chainEndOf(order: RetryRow): 'his' | 'final' | 'exhausted' | null {
  if (order.cancel_reason === 'OWNER') return 'his'
  if (order.cancel_refusal === null) return null
  if (order.cancel_at === null || retryVerdictOf(order.cancel_refusal, order.cancel_retcode) === 'final') return 'final'
  return tryOf(order) >= CANCEL_TRIES ? 'exhausted' : null
}

export function journalRetryOf(order: RetryRow, nowMs: number): JournalRetry {
  if (order.status !== 'PLACED' || order.cancel_id === null || order.cancel_reason === null) return { step: 'none' }
  if (order.cancel_reason === 'OWNER') return { step: 'his' }
  if (order.cancel_refusal === null) return { step: 'open' }
  const end = chainEndOf(order)
  const afterMs = CANCEL_RETRY_AFTER_MS[tryOf(order) - 1]
  if (end !== null || order.cancel_at === null || afterMs === undefined) return { step: end ?? 'exhausted' }
  const dueAtMs = Date.parse(order.cancel_at) + afterMs
  const tryNo = tryOf(order) + 1
  return nowMs >= dueAtMs ? { step: 'due', tryNo, afterMs } : { step: 'waiting', tryNo, dueAtMs }
}

/**
 * **Which written refusal is said — the desktop window's and the page's toast's one rule** (scope-warden's binding condition
 * 5): his own, always; the journal's, only when no try follows it — a final code, or its last try. A refusal with a try to
 * come is said by nothing but the card's line. Whether the try then comes (the reason may be gone, Q2 = A) changes nothing
 * here: the line states the try, never a promise.
 */
export const isLastRefusal = (order: RetryRow): boolean => order.cancel_refusal !== null && chainEndOf(order) !== null

/** The journal gave up: its last try refused with a code worth another — the window's sentence says its tries (string 2). */
export const gaveUp = (order: RetryRow): boolean => order.cancel_refusal !== null && chainEndOf(order) === 'exhausted'

/**
 * **Which of the journal's tries the card's line names** (FARSI §151 string 1, « · تلاش {n} از {max}») — the row's own try
 * from the second on, open, refused or carried out; its first only when refused with a try to come — a first cancel says
 * no try otherwise (today's words); his own never. The line states the try, never a promise: under Q2 = A the next may never
 * come.
 */
export function trySaidOf(order: RetryRow): number | null {
  if (order.cancel_reason === null || order.cancel_reason === 'OWNER') return null
  if (order.cancel_try !== null) return order.cancel_try
  return order.cancel_refusal !== null && !isLastRefusal(order) ? 1 : null
}

/** The tries a refusal's sentence names — `CANCEL_TRIES` when the journal gave up; null: today's sentence (`refusedSentenceOf`). */
export const triesSaidOf = (order: RetryRow): number | null => (gaveUp(order) ? CANCEL_TRIES : null)
