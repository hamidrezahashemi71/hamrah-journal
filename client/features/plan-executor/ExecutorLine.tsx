import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { outcomeUnknown } from '../../../shared/executor/plan-orders.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { isLive, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Tooltip } from '../../design/index.ts'
import { readExecutorAccount, readPlanOrders, type ExecutorAccountView } from './api.ts'
import { kindText, priceWatchOf, watchText } from './conditionText.ts'
import { DoubtAnswer } from './DoubtAnswer.tsx'
import { EditConditionsDialog } from './EditConditionsDialog.tsx'
import { readText, sendLine, statusText } from './gateText.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import styles from './PlanExecutor.module.css'
import { lineKeyOf, twoLive, unwatchedOf, watchedAt } from './settleWatch.ts'
import { useDoubtLook, useTurnUp } from './useSettleWatch.ts'

/** How often a live order's line asks for its answers — the server's own pass reads the EA's files at 5 s. */
const LIVE_REFRESH_MS = 5_000

/**
 * **A sent plan's status line** (EXEC-1 item 6, spec §5) — the newest request's status: «در انتظار پر شدن · تا 12:52»,
 * «رد شد: …», «پر شد», «منقضی شد», «لغو شد: قانون Q1». While the order is live it asks for its answers itself; once it
 * ends, the line stands as it is.
 *
 * **«لغو سفارش» is the plan's primary now** (UX-11 item 7, his ruling: one button with two faces, the separate one beside
 * this line goes; D-1035): the line keeps the order's time and conditions, and **every change of its status re-reads the
 * day** — placed, a cancel written, ended — so the header's face follows it (`OrderPrimary`).
 *
 * **The line that says how the time is kept is a button on a placed order** (UX-11 item 11, his ruling of 13:20; D-1036):
 * its own words and the pencil, «تغییر شرط‌های لغو» — a dialog that changes the cancel time and price by one press that
 * cancels the order and sends the plan again (`EditConditionsDialog`). The send list names a cancel a change made
 * «تغییر شرط‌ها» — read from the later order's `replaces` (0078), never guessed.
 *
 * **A send MetaTrader answered unclearly** (EXEC-SENT-1, D-1106): the line says it may have been placed and when the journal last
 * read the deals for it, and holds the doubt's two presses (`DoubtAnswer`) — or the card that holds its order. An adopted order
 * says what the executor does not watch for it; two of the plan's orders live at once is a line of its own; a not-placed one
 * that turns up, a toast (`useTurnUp`). It asks for the plan's orders itself while any of this may still move (`watchedAt`).
 */
export function ExecutorLine({ plan }: { plan: Card }) {
  const planId = plan.id
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { ordersOf, changed, accountId, enabled } = usePlanExecutor()
  const [editing, setEditing] = useState(false)
  const sends = ordersOf(planId)
  const fromDay = sends[0] ?? null
  const [order, setOrder] = useState<ExecutorOrder | null>(fromDay)
  const dayKey = lineKeyOf(sends)
  const seen = useRef(dayKey)
  // The EA's heartbeat, read only while an order sent with a price is placed (UX-10C, M3); undefined until the first read.
  const [beat, setBeat] = useState<ExecutorAccountView['heartbeat'] | undefined>(undefined)
  // The moment of the line's last read — what it judges a cancel's wait at («… — پاسخی نیامد», EXEC-CANCEL-1).
  const [polledAt, setPolledAt] = useState(() => Date.now())

  useEffect(() => {
    setOrder(fromDay)
    seen.current = dayKey
  }, [fromDay, dayKey])
  useTurnUp(plan, sends)
  const doubt = order !== null && outcomeUnknown(order)
  const look = useDoubtLook(planId, doubt ? order.id : null)

  const priced = order?.status === 'PLACED' && order.cancel_price !== null
  useEffect(() => {
    if (!priced) return undefined
    const read = (): void => { readExecutorAccount(accountId).then((view) => { setBeat(view.heartbeat) }, () => { setBeat(null) }) }
    read()
    const timer = window.setInterval(read, LIVE_REFRESH_MS)
    return () => { window.clearInterval(timer) }
  }, [priced, accountId])

  const watched = order !== null && watchedAt([order, ...sends], polledAt)
  useEffect(() => {
    if (!watched) return
    // The one timer here is the browser's, as the day rules' minute is (D-670): nothing on the server waits on it.
    const timer = window.setInterval(() => {
      void readPlanOrders(planId).then((orders) => {
        const newest = orders[0] ?? null
        setOrder(newest)
        setPolledAt(Date.now())
        const key = lineKeyOf(orders)
        if (key !== seen.current) {
          seen.current = key
          changed()
        }
      }, () => null)
    }, LIVE_REFRESH_MS)
    return () => { window.clearInterval(timer) }
  }, [watched, planId, changed])

  if (order === null) return null
  // A plan sent again (UX-9 item 1, his Q3): every earlier send, newest first, under the newest's line — the ledger's rows.
  const earlier = sends.filter((one) => one.id !== order.id)
  const watch = beat === undefined ? null : priceWatchOf(order, beat)
  const unwatched = unwatchedOf(order)
  return (
    <>
      <p className={styles.line} data-executor-status={order.status} data-executor-cancel-reason={order.cancel_reason ?? undefined} data-executor-ended-cause={order.ended_cause ?? undefined}>
        <span>{statusText(order, words, false, polledAt)}{doubt && words.settle.looking(readText(look, words))}</span>
      </p>
      {doubt && <DoubtAnswer key={order.id} order={order.id} look={look} place="line" onSaid={changed} />}
      {twoLive(sends) && <p className={styles.line} role="status" data-executor-two>{words.turnUp.two}</p>}
      {/* How its time is kept, while it may be in MetaTrader (his Q2) — and a price nobody is watching (M3). */}
      {isLive(order.status) && (
        <p className={styles.line} data-executor-kind={order.expiry_kind ?? 'unknown'}>
          {enabled && order.status === 'PLACED' && order.cancel_id === null ? (
            <span className={styles.kindPress}>
              <Tooltip text={words.edit.open}>
                <Button size="sm" variant="ghost" icon="edit" aria-label={`${words.edit.open}: ${kindText(order.expiry_kind, words)}`} data-executor-edit onClick={() => { setEditing(true) }}>
                  {kindText(order.expiry_kind, words)}
                </Button>
              </Tooltip>
            </span>
          ) : kindText(order.expiry_kind, words)}
        </p>
      )}
      {editing && createPortal(<EditConditionsDialog plan={plan} order={order} onClose={() => { setEditing(false) }} />, document.body)}
      {unwatched !== 'nothing' && <p className={styles.line} data-executor-unwatched={unwatched}>{words.settle.unwatched}{unwatched === 'time' && words.settle.unwatchedPast}</p>}
      {watch !== null && <p className={styles.line} role="status" data-executor-watch={watch.state}>{watchText(watch, words)}</p>}
      {earlier.length > 0 && (
        <ol className={styles.sends} data-executor-sends>
          {earlier.map((one) => <li key={one.id} data-executor-send={one.status}>{sendLine(one, words, sends.some((later) => later.replaces === one.id))}</li>)}
        </ol>
      )}
    </>
  )
}
