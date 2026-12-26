import { useEffect, useRef, useState } from 'react'

import { orderNameOf, refusedSentenceOf } from '../../../shared/executor/cancel-notice.ts'
import { triesSaidOf } from '../../../shared/executor/cancel-retry.ts'
import { lotsOfOrder } from '../../../shared/executor/order-pairs.ts'
import { refusalWordsOf } from '../../../shared/executor/refusal-words.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { CANCEL_ANSWER_MS, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useToast } from '../../design/index.ts'
import { readExecutorAccount, readPlanOrders } from './api.ts'
import { deadlineOf, faceKeyOf, refusedNow, unansweredAt, watchedOf, whyOf, type WatchedCancel } from './cancelWatch.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'

/** The deadline's read lands a moment after it, so the bound is judged past, never on its edge. */
const PAST_MS = 50

/**
 * **The plan's primary, watching its order's cancel** (EXEC-CANCEL-1, D-1089) — the clock and the reads for `cancelWatch.ts`'s
 * rules. Returns the moment the face is judged at (`primaryFaceOf`'s `nowMs`): kept in state and moved only by a read,
 * so the render stays pure.
 *
 * - **One timer**, at an open cancel's deadline: one read of the plan's orders; anything moved re-reads the day (`changed`),
 *   and the face judges the bound at the read's moment — «لغو سفارش» open again if MetaTrader never answered.
 * - **Two toasts, each once, keyed by the cancel** (`executor-cancel-<id>`: the queue keeps one per key, so a no-answer later
 *   refused becomes the refusal): a refusal the moment this mount sees it — his, or the journal's last (EXEC-CANCEL-2), in
 *   the desktop window's own sentence (`refusedSentenceOf`); no answer, at the deadline's read, his own only, with why as far
 *   as the heartbeat says.
 * - Nothing while SENT, nothing polled: a refusal reaches the face through the day's re-reads — at once on an open card (its
 *   line's poll), within `CANCEL_ANSWER_MS` on a folded one (this read). The desktop window is the server's, at once (D-1090).
 */
export function useCancelWatch(plan: Card, newest: ExecutorOrder | null): number {
  const { accountId, changed, replacing } = usePlanExecutor()
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const say = useToast()
  const [nowMs, setNowMs] = useState(() => Date.now())
  // When this mount began: a deadline already past then is the baseline — nothing is said of it.
  const [mountedAt] = useState(() => Date.now())
  const seen = useRef<WatchedCancel | null | undefined>(undefined)
  // What the timer's read compares with, speaks by and calls — the latest render's, not the one its effect started in, so
  // the timer is set once per deadline whatever else re-renders.
  const latest = useRef({ newest, replacing, words, changed, say, accountId })
  const name = (order: ExecutorOrder): string =>
    orderNameOf({ symbol: plan.symbol, direction: plan.direction, lots_hundredths: order.part == null ? plan.volume_lots_hundredths : lotsOfOrder(plan, order.part), ticket: order.order_ticket }, latest.current.words.notice)

  useEffect(() => {
    latest.current = { newest, replacing, words, changed, say, accountId }
    const previous = seen.current
    const current = watchedOf(newest)
    seen.current = current
    if (newest?.cancel_refusal == null || !refusedNow(previous, current, replacing)) return
    const why = refusalWordsOf(newest.cancel_refusal, newest.cancel_retcode, words)
    say({ key: `executor-cancel-${newest.cancel_id ?? ''}`, tone: 'error', text: refusedSentenceOf(name(newest), why, triesSaidOf(newest), words.notice) })
  })

  const deadline = deadlineOf(newest)
  const planId = plan.id
  useEffect(() => {
    if (deadline === null) return undefined
    // Mounted past the deadline (a reload, a day switch): the read opens the face, and nothing is said — the line says it.
    const quiet = mountedAt >= deadline
    let gone = false
    const read = async (): Promise<void> => {
      // The bound is reached: the face is judged now, whatever the read does — a read that never settles cannot hold it shut.
      setNowMs(Date.now())
      const orders = await readPlanOrders(planId).catch(() => null)
      if (gone) return
      const at = Date.now()
      setNowMs(at)
      if (orders === null) return
      // A half is followed by its own id: the plan's newest row is its other half's.
      const half = latest.current.newest?.part == null ? null : latest.current.newest.id
      const fresh = (half === null ? orders[0] : orders.find((one) => one.id === half)) ?? null
      if (faceKeyOf(fresh) !== faceKeyOf(latest.current.newest)) latest.current.changed()
      if (quiet || fresh === null || !unansweredAt(fresh, at, latest.current.replacing)) return
      const beat = await readExecutorAccount(latest.current.accountId).then((view) => view.heartbeat, () => null)
      if (gone) return
      const notice = latest.current.words.notice
      const why = whyOf(beat) === 'off' ? notice.whyOff : notice.whySilent
      latest.current.say({ key: `executor-cancel-${fresh.cancel_id ?? ''}`, tone: 'error', text: notice.noAnswer(name(fresh), String(CANCEL_ANSWER_MS / 1000), why) })
    }
    const timer = window.setTimeout(() => { void read() }, Math.max(0, deadline - Date.now()) + PAST_MS)
    return () => { gone = true; window.clearTimeout(timer) }
  }, [deadline, planId, mountedAt])

  return nowMs
}
