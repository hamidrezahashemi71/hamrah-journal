import { useEffect, useState } from 'react'

import { isLive, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { cancelOrder, readExecutorAccount, readPlanOrders, type ExecutorAccountView } from './api.ts'
import { kindText, priceWatchOf, watchText } from './conditionText.ts'
import { sendLine, statusText } from './gateText.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import styles from './PlanExecutor.module.css'

/** How often a live order's line asks for its answers — the server's own pass reads the EA's files at 5 s. */
const LIVE_REFRESH_MS = 5_000

/**
 * **A sent plan's status line** (EXEC-1 item 6, spec §5) — the newest request's status: «در انتظار پر شدن · تا 12:52»,
 * «رد شد: …», «پر شد», «منقضی شد», «لغو شد: قانون Q1». While the order is live it asks for its answers itself and offers
 * «لغو سفارش»; once it ends, the line stands as it is and the day is re-read once, so the card shows what followed.
 * A cancel that fails says why in a toast (D-818).
 */
export function ExecutorLine({ planId }: { planId: string }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { ordersOf, changed, accountId } = usePlanExecutor()
  const sends = ordersOf(planId)
  const fromDay = sends[0] ?? null
  const [order, setOrder] = useState<ExecutorOrder | null>(fromDay)
  const [busy, setBusy] = useState(false)
  // The EA's heartbeat, read only while an order sent with a price is placed (UX-10C, M3); undefined until the first read.
  const [beat, setBeat] = useState<ExecutorAccountView['heartbeat'] | undefined>(undefined)
  const say = useToast()

  useEffect(() => { setOrder(fromDay) }, [fromDay])

  const priced = order?.status === 'PLACED' && order.cancel_price !== null
  useEffect(() => {
    if (!priced) return undefined
    const read = (): void => { readExecutorAccount(accountId).then((view) => { setBeat(view.heartbeat) }, () => { setBeat(null) }) }
    read()
    const timer = window.setInterval(read, LIVE_REFRESH_MS)
    return () => { window.clearInterval(timer) }
  }, [priced, accountId])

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
    try {
      await cancelOrder(order.id)
      setOrder((await readPlanOrders(planId))[0] ?? order)
    } catch (cause) {
      say({ key: `executor-cancel-${planId}`, tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }
  // A plan sent again (UX-9 item 1, his Q3): every earlier send, newest first, under the newest's line — the ledger's rows.
  const earlier = sends.filter((one) => one.id !== order.id)
  const watch = beat === undefined ? null : priceWatchOf(order, beat)
  return (
    <>
      <p className={styles.line} data-executor-status={order.status} data-executor-cancel-reason={order.cancel_reason ?? undefined} data-executor-ended-cause={order.ended_cause ?? undefined}>
        <span>{statusText(order, words)}</span>
        {/* Only a placed order: a SENT one may not be in MetaTrader yet, and a cancel could overtake it (M2). */}
        {order.status === 'PLACED' && order.cancel_id === null && (
          <Button variant="ghost" size="sm" disabled={busy} data-executor-cancel onClick={() => { void cancel() }}>{words.cancelOrder}</Button>
        )}
      </p>
      {/* How its time is kept, while it may be in MetaTrader (his Q2) — and a price nobody is watching (M3). */}
      {isLive(order.status) && <p className={styles.line} data-executor-kind={order.expiry_kind ?? 'unknown'}>{kindText(order.expiry_kind, words)}</p>}
      {watch !== null && <p className={styles.line} role="status" data-executor-watch={watch.state}>{watchText(watch, words)}</p>}
      {earlier.length > 0 && (
        <ol className={styles.sends} data-executor-sends>
          {earlier.map((one) => <li key={one.id} data-executor-send={one.status}>{sendLine(one, words)}</li>)}
        </ol>
      )}
    </>
  )
}
