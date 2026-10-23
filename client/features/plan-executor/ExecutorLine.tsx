import { useEffect, useState } from 'react'

import { isLive, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { cancelOrder, readPlanOrders } from './api.ts'
import { statusText } from './gateText.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import styles from './PlanExecutor.module.css'

/** How often a live order's line asks for its answers — the server's own pass reads the EA's files at 5 s. */
const LIVE_REFRESH_MS = 5_000

/**
 * **A sent plan's status line** (EXEC-1 item 6, spec §5) — the newest request's status: «در انتظار پر شدن · تا 12:52»,
 * «رد شد: …», «پر شد», «منقضی شد», «لغو شد: قانون Q1». While the order is live it asks for its answers itself and offers
 * «لغو سفارش»; once it ends, the line stands as it is and the day is re-read once, so the card shows what followed.
 */
export function ExecutorLine({ planId }: { planId: string }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { ordersOf, changed } = usePlanExecutor()
  const fromDay = ordersOf(planId)[0] ?? null
  const [order, setOrder] = useState<ExecutorOrder | null>(fromDay)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { setOrder(fromDay) }, [fromDay])

  const live = order !== null && isLive(order.status)
  useEffect(() => {
    if (!live) return
    // The one timer here is the browser's, as the day rules' minute is (D-670): nothing on the server waits on it.
    const timer = window.setInterval(() => {
      void readPlanOrders(planId).then((orders) => {
        const newest = orders[0] ?? null
        setOrder(newest)
        if (newest !== null && !isLive(newest.status)) changed()
      }, () => null)
    }, LIVE_REFRESH_MS)
    return () => { window.clearInterval(timer) }
  }, [live, planId, changed])

  if (order === null) return null
  const cancel = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await cancelOrder(order.id)
      setOrder((await readPlanOrders(planId))[0] ?? order)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p className={styles.line} data-executor-status={order.status} data-executor-cancel-reason={order.cancel_reason ?? undefined}>
        <span>{statusText(order, words)}</span>
        {/* Only a placed order: a SENT one may not be in MetaTrader yet, and a cancel could overtake it (M2). */}
        {order.status === 'PLACED' && order.cancel_id === null && (
          <Button variant="ghost" size="sm" disabled={busy} data-executor-cancel onClick={() => { void cancel() }}>{words.cancelOrder}</Button>
        )}
      </p>
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
    </>
  )
}
