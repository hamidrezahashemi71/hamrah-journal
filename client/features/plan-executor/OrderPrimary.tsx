import { useState, type ReactNode } from 'react'

import { newestSendOf } from '../../../shared/executor/order-pairs.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { TriggerButton, TriggerInBody, TriggerStamp, useTriggerPress } from '../plan-trigger/TriggerPress.tsx'
import { cancelOrder } from './api.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import { primaryFaceOf, speakingOf } from './primaryFace.ts'
import { SendButton } from './SendButton.tsx'
import { useCancelWatch } from './useCancelWatch.ts'

/**
 * **An open plan's one primary button** (UX-11 item 7, his ruling of 2026-11-19 13:01; UX-11A2, D-1035) — in the card's
 * header, where «ثبت معامله» stood: «متاتریدر» (the send) while the plan has no live order, «لغو سفارش» while it has one,
 * never both — what it shows in every state is `primaryFaceOf`'s. With the account's switch off the journal sends
 * nothing and `record` («ثبت معامله») stays the primary, his plan-mode answer. Built by the list for an open plan only
 * (`recordsAs`), so it names no kind. The face follows the day's read of the plan's orders, which the status line
 * (`ExecutorLine`) keeps fresh while an order may be live — and, while a cancel waits, its own watch (`useCancelWatch`,
 * EXEC-CANCEL-1): drawn in every density, it opens the face on a folded card too.
 *
 * «لغو سفارش» is one press, as it was beside the status line (it removes an unfilled order — E-3; both of a two-target plan's); a refusal is the
 * server's sentence in a toast (D-818). «تریگر زد»'s undo strip lives here, so it outlives the press turning into the send.
 */
export function OrderPrimary({ plan, record }: { readonly plan: Card; readonly record: ReactNode }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { enabled, ordersOf } = usePlanExecutor()
  const trigger = useTriggerPress(plan)
  const say = useToast()
  const [busy, setBusy] = useState(false)
  const { send } = newestSendOf(enabled ? ordersOf(plan.id) : [])
  // A refused cancel opens the face at once; an unanswered one at the watch's read, CANCEL_ANSWER_MS on (EXEC-CANCEL-1).
  // Each half of a two-target send has its own cancel, so its own watch (D-1239).
  const nowMs = Math.max(useCancelWatch(plan, send[0] ?? null), useCancelWatch(plan, send[1] ?? null))
  const face = primaryFaceOf({ enabled, plan, newest: speakingOf(send, nowMs), nowMs })

  const cancel = async (orderId: string): Promise<void> => {
    setBusy(true)
    try {
      if ((await cancelOrder(orderId)) === 'not-now') say({ key: `executor-cancel-${plan.id}`, tone: 'error', text: words.cancelNotNow })
    } catch (cause) {
      say({ key: `executor-cancel-${plan.id}`, tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }

  let button: ReactNode
  if (face.face === 'none') button = null
  else if (face.face === 'record') button = record
  else if (face.face === 'trigger') button = <TriggerButton press={trigger.press} busy={trigger.busy} />
  else if (face.face === 'send') button = <SendButton plan={plan} />
  else {
    button = (
      <Button
        size="sm" variant="secondary" data-executor-cancel data-executor-cancel-state={face.state}
        disabled={busy || (face.state !== 'ready' && face.state !== 'retry')} onClick={() => { void cancel(face.order) }}
      >
        {face.state === 'cancelling' ? words.cancelling : words.cancelOrder}
      </Button>
    )
  }
  return <>{button}{trigger.strip}</>
}

/**
 * **The plan body's offer row, beside the closure control** (UX-11A2 item 7): with the switch on, the manual «ثبت معامله»
 * in the lesser place the send had — recording is automatic by default — and the trigger's stamp once pressed; with it
 * off, «تریگر زد» or its stamp, as before (the record is still the header's primary).
 */
export function OrderOffer({ plan, record }: { readonly plan: Card; readonly record: ReactNode }) {
  const { enabled } = usePlanExecutor()
  return enabled ? <>{record}<TriggerStamp plan={plan} /></> : <TriggerInBody plan={plan} />
}
