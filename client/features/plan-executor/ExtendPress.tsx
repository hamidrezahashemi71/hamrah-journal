import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { brokerStampIso, brokerUnixOfStamp } from '../../../shared/broker-clock.ts'
import { proposedEnd, whyNotExtendable } from '../../../shared/executor/extendable.ts'
import { newestSendOf } from '../../../shared/executor/order-pairs.ts'
import { brokerMinuteOf } from '../../../shared/plan-cancel.ts'
import { alternativesOf } from '../../../shared/scenarios/standing.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import type { ClosureSource } from '../../../shared/schemas/plan-closure.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { requestSend, SEND_REQUEST_MS } from '../../app/sendRequest.ts'
import { Button, Dialog, Field, TextInput, useToast } from '../../design/index.ts'
import { useScenarios } from '../scenarios/index.ts'
import { extendPlan } from './api.ts'
import { conditionText } from './conditionText.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import { usePlanExecutor } from './PlanExecutorContext.tsx'
import styles from './PlanExecutor.module.css'

/** What the card's list knows of the plan's end, and the plan's orders do not. */
export interface PlanEnd {
  readonly closure: ClosureSource | null
  /** A trade is recorded from it. */
  readonly recorded: boolean
  /** The level the engine saw its structural cancel touched at; null when it saw none. */
  readonly touchedLevel: number | null
}

/**
 * The broker's clock now, by the offset the order itself was sent with: `expires_broker` less `expires_at`. An order of today only
 * is ever extended, so it is today's offset. Null on an order older than 0078, which kept no `expires_at`.
 */
export function brokerNowOfOrder(order: Pick<ExecutorOrder, 'expires_broker' | 'expires_at'>, nowMs: number): number | null {
  if (order.expires_at === null) return null
  return Math.floor(nowMs / 1000) + brokerUnixOfStamp(order.expires_broker) - Math.round(Date.parse(order.expires_at) / 1000)
}

/**
 * **«تمدید…»** (SCAN-2, D-1268) — on the line of an order MetaTrader ended by its time, while nothing else ended the plan
 * (`whyNotExtendable`, the server's own rule, judged there again). One box, the time; the plan opens again with it and the send dialog
 * opens on it. **Nothing is sent here**: «ارسال» in that dialog is his.
 *
 * The dialog is asked for only once the card on screen holds the new time: it opens on the card's own «ساعت انقضا», and asked
 * for at the answer it would open on the old one. A card that has not come by then is given up on, and the toast says where the press
 * is: never a dialog minutes later.
 */
export function ExtendPress({ plan, orders, end }: { readonly plan: Card; readonly orders: readonly ExecutorOrder[]; readonly end: PlanEnd }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const say = useToast()
  const { handHoldOf } = usePlanExecutor()
  const { members } = useScenarios()
  const [open, setOpen] = useState(false)
  const [asked, setAsked] = useState<number | null>(null)
  const { closure } = end
  const held = plan.plan_expiry_broker_minute
  const lapsed = words.extend.sendByHand
  useEffect(() => {
    if (asked === null) return undefined
    const byHand = (): void => { say({ key: `executor-extend-${plan.id}`, tone: 'info', text: lapsed }) }
    if (closure === null && held === asked) {
      setAsked(null)
      requestSend(plan.id, byHand)
      return undefined
    }
    const timer = setTimeout(() => { setAsked(null); byHand() }, SEND_REQUEST_MS)
    return () => { clearTimeout(timer) }
  }, [asked, closure, held, plan.id, say, lapsed])

  const order = newestSendOf(orders).send[0]
  const heldByHand = handHoldOf(plan.id)?.released_at === null
  const otherFilled = alternativesOf(members ?? [], plan.id).some((other) => other.state === 'filled')
  const brokerNow = order === undefined ? null : brokerNowOfOrder(order, Date.now())
  if (order === undefined || brokerNow === null || whyNotExtendable({ plan, ...end, heldByHand, otherFilled, orders, brokerNow }) !== null) return null
  return (
    <>
      <p className={styles.line}>
        <Button size="sm" variant="ghost" icon="clock" data-executor-extend onClick={() => { setOpen(true) }}>{words.extend.press}</Button>
      </p>
      {open && createPortal(
        <ExtendDialog planId={plan.id} proposed={proposedEnd(order, brokerNow)} onClose={() => { setOpen(false) }} onExtended={(minute) => { setOpen(false); setAsked(minute) }} />,
        document.body,
      )}
    </>
  )
}

interface ExtendDialogProps {
  readonly planId: string
  /** What the box opens on, a broker unix; null when the day has no room left. */
  readonly proposed: number | null
  readonly onClose: () => void
  readonly onExtended: (minute: number) => void
}

export function ExtendDialog({ planId, proposed, onClose, onExtended }: ExtendDialogProps) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const said = words.extend
  const [until, setUntil] = useState(() => (proposed === null ? '' : brokerStampIso(proposed).slice(11, 16)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const minute = brokerMinuteOf(until)

  const press = async (): Promise<void> => {
    if (minute === null) return
    setBusy(true)
    setError(null)
    try {
      const answer = await extendPlan(planId, until.trim())
      if ('extended' in answer) {
        onExtended(minute)
        return
      }
      setError(answer.refused === 'time' ? conditionText(answer.reason, words, String) : answer.refused === 'deals-unread' ? said.dealsUnread : said.refused)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open title={said.title} onClose={onClose}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{words.cancel}</Button>
          <Button variant="primary" disabled={minute === null || busy} data-executor-extend-confirm onClick={() => { void press() }}>{said.confirm}</Button>
        </>
      )}
    >
      <Field label={said.until} {...(until !== '' && minute === null ? { error: said.untilError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput
            id={id} aria-describedby={describedBy} aria-invalid={invalid} dir="ltr" inputMode="numeric" data-executor-extend-until
            value={until} onChange={(event) => { setUntil(event.target.value) }}
          />
        )}
      </Field>
      {proposed === null && <p className={styles.muted}>{said.noRoom}</p>}
      <p className={styles.muted} data-executor-extend-lapses>{said.lapses}</p>
      {error !== null && <p className={styles.error} role="alert" data-executor-extend-refused>{error}</p>}
    </Dialog>
  )
}
