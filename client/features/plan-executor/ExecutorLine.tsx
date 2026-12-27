import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { newestSendOf } from '../../../shared/executor/order-pairs.ts'
import { outcomeUnknown } from '../../../shared/executor/plan-orders.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { isLive, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { Button, Tooltip } from '../../design/index.ts'
import { readExecutorAccount, type ExecutorAccountView } from './api.ts'
import { kindText, priceWatchOf, watchText } from './conditionText.ts'
import { orderEndOf } from './dayOrders.ts'
import { DoubtAnswer } from './DoubtAnswer.tsx'
import { EditConditionsDialog } from './EditConditionsDialog.tsx'
import { ExtendPress, type PlanEnd } from './ExtendPress.tsx'
import { halfText, readText, sendLine, statusText } from './gateText.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import styles from './PlanExecutor.module.css'
import { twoLive, unwatchedOf } from './settleWatch.ts'
import { useDoubtLook, useTurnUp } from './useSettleWatch.ts'

/** How often a priced order's line asks whether the EA is there to watch it. */
const BEAT_REFRESH_MS = 5_000

/**
 * **A sent plan's status line** (EXEC-1 item 6, spec §5) — the newest request's status: «در انتظار پر شدن · تا 12:52»,
 * «رد شد: …», «پر شد», «منقضی شد», «لغو شد: قانون Q1». It reads the scope's orders, which the day asks for itself while any of
 * them may still move (`useDayOrders`, ORDER-END-1, D-1111 — it had been this line's own timer, so a row without a line had none).
 *
 * **«لغو سفارش» is the plan's primary now** (UX-11 item 7, his ruling: one button with two faces, the separate one beside
 * this line goes; D-1035): the line keeps the order's time and conditions, and **every change of its status re-reads the
 * day** — placed, a cancel written, ended — the scope's watch, so the header's face follows it (`OrderPrimary`).
 *
 * **The line that says how the time is kept is a button on a placed order** (UX-11 item 11, his ruling of 13:20; D-1036):
 * its own words and the pencil, «تغییر شرط‌های لغو» — a dialog that changes the cancel time and price by one press that
 * cancels the order and sends the plan again (`EditConditionsDialog`). The send list names a cancel a change made
 * «تغییر شرط‌ها» — read from the later order's `replaces` (0078), never guessed.
 *
 * **A send MetaTrader answered unclearly** (EXEC-SENT-1, D-1106): the line says it may have been placed and when the journal last
 * read the deals for it, and holds the doubt's two presses (`DoubtAnswer`) — or the card that holds its order. An adopted order
 * says what the executor does not watch for it; two of the plan's orders live at once is a line of its own; a not-placed one
 * that turns up, a toast (`useTurnUp`).
 *
 * **A two-target send is two orders, a line each** (PLAN-PARTS-2, D-1239), by the orders' own `part` — so a half refused beside a
 * live one is said, and why, in the refusal's ink. What both share — their time, their price — is said once. «تغییر شرط‌های لغو» is not
 * offered on it: the card says what to do instead (§P4).
 *
 * **An order that ended by its time offers «تمدید…»** under it (SCAN-2, D-1268, `ExtendPress`) — `end` is what the list knows of the plan.
 */
export function ExecutorLine({ plan, end }: { plan: Card; end: PlanEnd }) {
  const planId = plan.id
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { ordersOf, readAt, changed, accountId, enabled } = usePlanExecutor()
  const [editing, setEditing] = useState(false)
  const sends = ordersOf(planId)
  const { send, earlier } = newestSendOf(sends)
  // What the halves share is read from one that is still live.
  const order = send.find((one) => isLive(one.status)) ?? send[0] ?? null
  // The EA's heartbeat, read only while an order sent with a price is placed (UX-10C, M3); undefined until the first read.
  const [beat, setBeat] = useState<ExecutorAccountView['heartbeat'] | undefined>(undefined)
  useTurnUp(plan, sends)

  const priced = order?.status === 'PLACED' && order.cancel_price !== null
  useEffect(() => {
    if (!priced) return undefined
    const read = (): void => { readExecutorAccount(accountId).then((view) => { setBeat(view.heartbeat) }, () => { setBeat(null) }) }
    read()
    const timer = window.setInterval(read, BEAT_REFRESH_MS)
    return () => { window.clearInterval(timer) }
  }, [priced, accountId])

  if (order === null) return null
  const watch = beat === undefined ? null : priceWatchOf(order, beat)
  const unwatched = unwatchedOf(order)
  return (
    <>
      {send.map((one) => <OrderLine key={one.id} order={one} planId={planId} readAt={readAt} onSaid={changed} missing={(one.status === 'REFUSED' || one.status === 'UNSENT') && isLive(order.status)} />)}
      {enabled && <ExtendPress plan={plan} orders={sends} end={end} />}
      {twoLive(sends) && <p className={styles.line} role="status" data-executor-two>{words.turnUp.two}</p>}
      {/* How its time is kept, while it may be in MetaTrader (his Q2) — and a price nobody is watching (M3). */}
      {isLive(order.status) && (
        <p className={styles.line} data-executor-kind={order.expiry_kind ?? 'unknown'}>
          {enabled && order.status === 'PLACED' && order.cancel_id === null && order.part === null ? (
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
      {isLive(order.status) && order.part !== null && <p className={styles.line} data-executor-no-edit>{words.halves.noEdit}</p>}
      {editing && createPortal(<EditConditionsDialog plan={plan} order={order} onClose={() => { setEditing(false) }} />, document.body)}
      {unwatched !== 'nothing' && <p className={styles.line} data-executor-unwatched={unwatched}>{words.settle.unwatched}{unwatched === 'time' && words.settle.unwatchedPast}</p>}
      {watch !== null && <p className={styles.line} role="status" data-executor-watch={watch.state}>{watchText(watch, words)}</p>}
      {/* A plan sent again (UX-9 item 1, his Q3): every earlier send, newest first, under the newest's line — the ledger's rows. */}
      {earlier.length > 0 && (
        <ol className={styles.sends} data-executor-sends>
          {earlier.map((one) => <li key={one.id} data-executor-send={one.status}>{sendLine(one, words, sends.some((later) => later.replaces === one.id))}</li>)}
        </ol>
      )}
    </>
  )
}

/** One order's status, and the two presses of its doubt. `missing`: this half has no order while the other is live. */
function OrderLine({ order, planId, readAt, onSaid, missing }: { readonly order: ExecutorOrder; readonly planId: string; readonly readAt: number; readonly onSaid: () => void; readonly missing: boolean }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const doubt = outcomeUnknown(order)
  const look = useDoubtLook(planId, doubt ? order.id : null)
  return (
    <>
      <p className={missing ? `${styles.line ?? ''} ${styles.missing ?? ''}` : styles.line} data-executor-status={order.status} data-executor-part={order.part ?? undefined} data-executor-cancel-reason={order.cancel_reason ?? undefined} data-executor-ended-cause={order.ended_cause ?? undefined}>
        <span>{halfText(order, statusText(order, words, false, readAt), words)}{doubt && words.settle.looking(readText(look, words))}</span>
      </p>
      {doubt && <DoubtAnswer order={order.id} look={look} place="line" onSaid={onSaid} />}
    </>
  )
}

/**
 * **A compact row's one mark for an order that has ended** (ORDER-END-1 part 1, D-1111): «فشرده» draws no line (D-1064), so the line's
 * own words are the glyph's name and its tooltip — said by nobody else on that row. Nothing while the order is live: the
 * primary says that.
 */
export function OrderEndMark({ plan }: { plan: Card }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const { ordersOf, readAt } = usePlanExecutor()
  const sends = ordersOf(plan.id)
  const end = orderEndOf(sends)
  if (end === null) return null
  const said = newestSendOf(sends).send.map((one) => halfText(one, statusText(one, words, false, readAt), words)).join(' · ')
  return (
    <Tooltip text={said}>
      <span className={styles.endMark} role="img" aria-label={said} data-order-end={end.status}><Icon name="square" size="feed" /></span>
    </Tooltip>
  )
}
