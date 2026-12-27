import { hc } from 'hono/client'

import type { ConditionReason, ConditionVerdict } from '../../../shared/executor/cancel-conditions.ts'
import type { PlanGateAnswer } from '../../../shared/executor/plan-gates.ts'
import type { SendVerdict } from '../../../shared/executor/send-gates.ts'
import type { ChartLevelLines, SendConditions } from '../../../shared/schemas/exec-send.ts'
import type { CancelRefusalCode, Heartbeat } from '../../../shared/executor/protocol.ts'
import type { SettleSaid } from '../../../shared/schemas/exec-settle.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import type { PlanDraft } from '../../../shared/schemas/plan-draft.ts'
import type { ExecutorAppType } from '../../../server/http/executor-routes.ts'
import { REVEAL_HEADER } from '../../../shared/secret-reveal.ts'
import type { SendPreview } from '../../../server/executor/service.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged, announced } from '../../app/dayChanged.ts'

/**
 * The plan executor's routes (`/api/executor`, EXEC-1): the dialog's read, his confirmed send, «لغو سفارش», a plan's
 * orders, and Settings → «حساب»'s line. A refusal comes back as the server's own answer, thrown for the control to show.
 */
const executor = hc<ExecutorAppType>('/api/executor')

export interface Preflight {
  readonly verdict: SendVerdict
  /** His cancel conditions, judged as they stand (UX-10C). */
  readonly conditions: ConditionVerdict
  readonly preview: SendPreview
  /** The plan's two level lines as stored — what the two «روی چارت» open on (CHART-1, D-1135). */
  readonly chart_lines: ChartLevelLines
}

/** A ✖ at the press: the rows as they stand now, S1–S10 and his conditions (UX-10C). */
export interface Refusal {
  readonly verdict: SendVerdict
  readonly conditions: ConditionVerdict
}

export interface ExecutorAccountView {
  readonly executor_enabled: 0 | 1
  readonly login: number | null
  readonly heartbeat: (Heartbeat & { readonly age_ms: number }) | null
  readonly token: { readonly set: false } | { readonly set: true; readonly last4: string }
}

/** The dialog's read with his conditions as they stand (UX-10C) — resolved on the server, at this read. */
export async function readPreflight(planId: string, conditions: SendConditions, signal?: AbortSignal): Promise<Preflight> {
  return unwrap<Preflight>(await executor.plans[':id'].preflight.$get({ param: { id: planId }, query: conditions }, signal === undefined ? {} : { init: { signal } }))
}

/** The plan form's live rows (PLAN-2 item 3): S1–S6 of the draft as it stands. A read — nothing is saved by it. */
export async function readPlanGates(draft: PlanDraft, signal: AbortSignal): Promise<PlanGateAnswer> {
  return unwrap<PlanGateAnswer>(await executor['plan-gates'].$post({ json: draft }, { init: { signal } }))
}

/**
 * His confirmed press, with his conditions — judged again there; a ✖ is never sent without the condition (M4). A ✖
 * answers 409 with the rows as they stand now — returned, not thrown, so the dialog redraws them.
 */
export async function sendPlan(planId: string, conditions: SendConditions, chartLines?: ChartLevelLines): Promise<{ sent: ExecutorOrder } | { refused: Refusal | null }> {
  // `chart_lines` only when the dialog offered a «روی چارت»: absent, the send writes nothing of the chart (D-1135).
  const response = await executor.plans[':id'].send.$post({ param: { id: planId }, json: chartLines === undefined ? conditions : { ...conditions, chart_lines: chartLines } })
  if (response.status === 409) {
    const body = (await response.json()) as Partial<Refusal>
    return { refused: body.verdict === undefined || body.conditions === undefined ? null : { verdict: body.verdict, conditions: body.conditions } }
  }
  announceDayChanged()
  return { sent: await unwrap<ExecutorOrder>(response) }
}

/** «تمدید…» (SCAN-2, D-1268): the expired plan opened again with this time; sends nothing. A refusal is an answer (409), and says why. */
export async function extendPlan(planId: string, until: string): Promise<{ readonly extended: true } | { readonly refused: 'time'; readonly reason: ConditionReason } | { readonly refused: 'deals-unread' | 'other' }> {
  const response = await executor.plans[':id'].extend.$post({ param: { id: planId }, json: { until } })
  if (response.status === 409) {
    const body = (await response.json()) as { readonly refused?: string; readonly reason?: ConditionReason }
    if (body.refused === 'time' && body.reason !== undefined) return { refused: 'time', reason: body.reason }
    if (body.refused === 'deals-unread') return { refused: 'deals-unread' }
    announceDayChanged() // what ended it meanwhile is drawn
    return { refused: 'other' }
  }
  await unwrap<unknown>(response)
  announceDayChanged()
  return { extended: true }
}

export async function readPlanOrders(planId: string): Promise<ExecutorOrder[]> {
  return unwrap<ExecutorOrder[]>(await executor.plans[':id'].orders.$get({ param: { id: planId } }))
}

/**
 * «لغو سفارش» — `not-now` when the server refused it (409): a cancel already open (a journal try in flight, EXEC-CANCEL-2)
 * or the order no longer live — a folded card's face can lag the ledger (D-1089). The day is read again either way, so the
 * face shows «در حال لغو» or the order's end at once.
 */
export async function cancelOrder(orderId: string): Promise<'cancelled' | 'not-now'> {
  const response = await executor.orders[':id'].cancel.$post({ param: { id: orderId } })
  if (response.status === 409) {
    announceDayChanged()
    return 'not-now'
  }
  await unwrap<unknown>(response)
  announceDayChanged()
  return 'cancelled'
}

/**
 * **His word on a send MetaTrader answered unclearly** (EXEC-SENT-1, D-1106). Two refusals are answers, not failures (409):
 * `settled` — the journal's read had already said what became of it, so the day is read again — and `not-a-candidate`: what he
 * said is not what its last read of MetaTrader shows; nothing was recorded.
 */
export async function settleSaid(orderId: string, said: SettleSaid): Promise<'recorded' | 'settled' | 'not-a-candidate'> {
  const response = await executor.orders[':id'].settle.$post({ param: { id: orderId }, json: said })
  if (response.status === 409) {
    const body = (await response.json()) as { readonly refused?: string }
    if (body.refused === 'not-a-candidate') return 'not-a-candidate'
    announceDayChanged()
    return 'settled'
  }
  await unwrap<unknown>(response)
  announceDayChanged()
  return 'recorded'
}

/** What the server answers his change of a live order's conditions (UX-11 item 11, `replace.ts`). */
export type ReplaceAnswer =
  | { readonly outcome: 'sent'; readonly order: ExecutorOrder }
  | { readonly outcome: 'second-refused'; readonly verdict: SendVerdict; readonly conditions: ConditionVerdict }
  | { readonly outcome: 'filled' } | { readonly outcome: 'no-answer' } | { readonly outcome: 'no-read' } | { readonly outcome: 'not-sent' }
  /** The order was no longer live at the press — ended, filled or cancelled meanwhile; nothing was written. */
  | { readonly outcome: 'not-live' }
  /** The EA refused the replace's cancel — with MetaTrader's code when it explains a SEND_FAILED (0083). */
  | { readonly outcome: 'cancel-refused'; readonly code: CancelRefusalCode; readonly retcode: number | null }
  | { readonly outcome: 'refused'; readonly refusal: Refusal | null }

/** The dialog's read: every gate and condition of the send that would replace this live order — its preflight's shape. */
export async function readReplacePreview(orderId: string, conditions: SendConditions, signal?: AbortSignal): Promise<Preflight> {
  return unwrap<Preflight>(await executor.orders[':id'].replace.$get({ param: { id: orderId }, query: conditions }, signal === undefined ? {} : { init: { signal } }))
}

/**
 * His one press: the order cancelled and the plan sent again, both on the server, which answers once both are done or
 * the wait ends. A ✖ before anything was written is `refused` (409), its rows to redraw; the day is re-read after any other.
 */
export async function replaceOrder(orderId: string, conditions: SendConditions): Promise<ReplaceAnswer> {
  const response = await executor.orders[':id'].replace.$post({ param: { id: orderId }, json: conditions })
  if (response.status === 409) {
    const body = (await response.json()) as Partial<Refusal> & { readonly refused?: string }
    // The card is read again: what ended the order is on it now (data-integrity-reviewer's m1).
    if (body.refused === 'not-live') return announced(Promise.resolve({ outcome: 'not-live' as const }))
    return { outcome: 'refused', refusal: body.verdict === undefined || body.conditions === undefined ? null : { verdict: body.verdict, conditions: body.conditions } }
  }
  try {
    return await unwrap<ReplaceAnswer>(response)
  } finally {
    // Whatever came back — a failure after the cancel too (m2) — the card reads the ledger again.
    announceDayChanged()
  }
}

export async function readExecutorAccount(accountId: string, signal?: AbortSignal): Promise<ExecutorAccountView> {
  return unwrap<ExecutorAccountView>(await executor.accounts[':id'].$get({ param: { id: accountId } }, signal === undefined ? {} : { init: { signal } }))
}

/** The token itself, on his press of the eye or the copy icon (UX-7 item 1, D-846) — the EA's input needs it pasted. */
export async function revealExecutorToken(): Promise<string> {
  return (await unwrap<{ token: string }>(await executor.token.$get(undefined, { headers: { [REVEAL_HEADER]: '1' } }))).token
}

export async function saveExecutorToken(token: string): Promise<{ set: true; last4: string }> {
  return announced(unwrap<{ set: true; last4: string }>(await executor.token.$put({ json: { token } })))
}
