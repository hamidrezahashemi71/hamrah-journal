import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import type { Card } from '../../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import strip from '../cards/deletion/UndoDeleteStrip.module.css'
import { clockTime } from '../cards/time.ts'
import { markTriggered, unmarkTriggered } from './api.ts'
import { PLAN_TRIGGER_WORDS } from './locale/index.ts'
import { secondsLeft, TRIGGER_UNDO_MS, triggerSlotOf } from './trigger.ts'
import styles from './PlanTrigger.module.css'

const TICK_MS = 250

/**
 * **«تریگر زد» on a plan made from a prep level** (UX-8 A2, the owner's ruling of 2026-11-12, D-978). Its figures are
 * approximate words until the trigger fires (A1), so the send waits for his one press: it stamps the minute, and the
 * send takes the press's slot. For fifteen seconds after the press the deletion strip's look offers «برگرداندن» (P5);
 * the server refuses the undo once an order was sent. The lock itself is S1's at the server — the absent send is not it.
 *
 * **Where the press stands** (UX-11A2 item 7, D-1035): with the account's switch on, in the plan's one primary button
 * (`OrderPrimary`, «متاتریدر» after it); with it off, in the body as before (`TriggerInBody`). Either holds the strip in
 * the component that stays — so the strip outlives the press turning into the send.
 */
export function useTriggerPress(plan: Card): { readonly press: () => void; readonly busy: boolean; readonly strip: ReactNode } {
  const words = useWords(PLAN_TRIGGER_WORDS)
  const say = useToast()
  const [busy, setBusy] = useState(false)
  const [undo, setUndo] = useState<{ readonly endsAt: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (undo === null) return undefined
    const timer = window.setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (at >= undo.endsAt) setUndo(null)
    }, TICK_MS)
    return () => { window.clearInterval(timer) }
  }, [undo])

  const press = async (): Promise<void> => {
    setBusy(true)
    try {
      await markTriggered(plan.id)
      const at = Date.now()
      setNow(at)
      setUndo({ endsAt: at + TRIGGER_UNDO_MS })
    } catch {
      say({ key: `plan-trigger-${plan.id}`, tone: 'error', text: words.notStamped })
    } finally {
      setBusy(false)
    }
  }
  const takeBack = async (): Promise<void> => {
    setUndo(null)
    try {
      await unmarkTriggered(plan.id)
    } catch {
      say({ key: `plan-trigger-${plan.id}`, tone: 'error', text: words.notUndone })
    }
  }

  const time = stampOf(plan)
  return {
    press: () => { void press() },
    busy,
    strip: undo !== null && time !== null && createPortal(
      <div className={strip.strip} data-trigger-strip>
        <p className={strip.text} role="status">{words.strip(time, secondsLeft(undo.endsAt, now))}</p>
        <Button variant="primary" size="sm" onClick={() => { void takeBack() }}>{words.undo}</Button>
        <Button variant="ghost" size="sm" aria-label={words.dismiss} onClick={() => { setUndo(null) }}>×</Button>
      </div>,
      document.body,
    ),
  }
}

/** Stored in UTC: shown at his own clock, as every time on a card is. */
const stampOf = (plan: Card): string | null => (plan.triggered_at === null ? null : clockTime(nowIsoWithOffset(new Date(plan.triggered_at))))

/** The press itself — a secondary `sm`, where the send would be. */
export function TriggerButton({ press, busy }: { readonly press: () => void; readonly busy: boolean }) {
  const words = useWords(PLAN_TRIGGER_WORDS)
  return <Button size="sm" variant="secondary" disabled={busy} data-plan-trigger onClick={press}>{words.press}</Button>
}

/** «تریگر: 10:42» — the stamp's quiet line, once he pressed it; nothing on any other plan. */
export function TriggerStamp({ plan }: { readonly plan: Card }) {
  const words = useWords(PLAN_TRIGGER_WORDS)
  const time = stampOf(plan)
  return time === null ? null : <span className={styles.stamp} data-plan-triggered>{words.stamped(time)}</span>
}

/** **With the switch off**: the press, or its stamp once pressed, in the plan's body — where it always stood. */
export function TriggerInBody({ plan }: { readonly plan: Card }) {
  const trigger = useTriggerPress(plan)
  return (
    <>
      {triggerSlotOf(plan) === 'awaiting' ? <TriggerButton press={trigger.press} busy={trigger.busy} /> : <TriggerStamp plan={plan} />}
      {trigger.strip}
    </>
  )
}
