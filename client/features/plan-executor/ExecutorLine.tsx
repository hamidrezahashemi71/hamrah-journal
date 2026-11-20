import { useEffect, useRef, useState } from 'react'

import { isLive, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { readExecutorAccount, readPlanOrders, type ExecutorAccountView } from './api.ts'
import { kindText, priceWatchOf, watchText } from './conditionText.ts'
import { sendLine, statusText } from './gateText.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import styles from './PlanExecutor.module.css'

/** How often a live order's line asks for its answers — the server's own pass reads the EA's files at 5 s. */
const LIVE_REFRESH_MS = 5_000

/** What the header's face reads of the newest order (`primaryFaceOf`): a change in any of it re-reads the day. */
const faceKey = (order: ExecutorOrder | null): string => (order === null ? '' : `${order.id} ${order.status} ${order.cancel_id ?? ''}`)

/**
 * **A sent plan's status line** (EXEC-1 item 6, spec §5) — the newest request's status: «در انتظار پر شدن · تا 12:52»,
 * «رد شد: …», «پر شد», «منقضی شد», «لغو شد: قانون Q1». While the order is live it asks for its answers itself; once it
 * ends, the line stands as it is.
 *
 * **«لغو سفارش» is the plan's primary now** (UX-11 item 7, his ruling: one button with two faces, the separate one beside
 * this line goes; D-1035): the line keeps the order's time and conditions, and **every change of its status re-reads the
 * day** — placed, a cancel written, ended — so the header's face follows it (`OrderPrimary`).
 */
export function ExecutorLine({ planId }: { planId: string }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { ordersOf, changed, accountId } = usePlanExecutor()
  const sends = ordersOf(planId)
  const fromDay = sends[0] ?? null
  const [order, setOrder] = useState<ExecutorOrder | null>(fromDay)
  const seen = useRef(faceKey(fromDay))
  // The EA's heartbeat, read only while an order sent with a price is placed (UX-10C, M3); undefined until the first read.
  const [beat, setBeat] = useState<ExecutorAccountView['heartbeat'] | undefined>(undefined)

  useEffect(() => {
    setOrder(fromDay)
    seen.current = faceKey(fromDay)
  }, [fromDay])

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
        const key = faceKey(newest)
        if (key !== seen.current) {
          seen.current = key
          changed()
        }
      }, () => null)
    }, LIVE_REFRESH_MS)
    return () => { window.clearInterval(timer) }
  }, [live, planId, changed])

  if (order === null) return null
  // A plan sent again (UX-9 item 1, his Q3): every earlier send, newest first, under the newest's line — the ledger's rows.
  const earlier = sends.filter((one) => one.id !== order.id)
  const watch = beat === undefined ? null : priceWatchOf(order, beat)
  return (
    <>
      <p className={styles.line} data-executor-status={order.status} data-executor-cancel-reason={order.cancel_reason ?? undefined} data-executor-ended-cause={order.ended_cause ?? undefined}>
        <span>{statusText(order, words)}</span>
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
