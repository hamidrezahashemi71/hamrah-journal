import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import type { Card } from '../../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import strip from '../cards/deletion/UndoDeleteStrip.module.css'
import { clockTime } from '../cards/time.ts'
import { SendButton } from '../plan-executor/SendButton.tsx'
import { markTriggered, unmarkTriggered } from './api.ts'
import { PLAN_TRIGGER_WORDS } from './locale/index.ts'
import { secondsLeft, TRIGGER_UNDO_MS, triggerSlotOf } from './trigger.ts'
import styles from './PlanTrigger.module.css'

const TICK_MS = 250

/**
 * **«تریگر زد», where «ارسال» would be, on a plan made from a prep level** (UX-8 A2, the owner's ruling of 2026-11-12,
 * D-978). Its figures are approximate words until the trigger fires (A1), so the send waits for his one press: it
 * stamps the minute, and «ارسال» takes its place with the stamp beside it. For fifteen seconds after the press the
 * deletion strip's look offers «برگرداندن» (P5); the server refuses the undo once an order was sent. A plan not made
 * from a prep level shows «ارسال» exactly as before. The lock itself is S1's at the server — the absent button is not it.
 */
export function TriggerOrSend({ plan }: { plan: Card }) {
  const words = useWords(PLAN_TRIGGER_WORDS)
  const say = useToast()
  const slot = triggerSlotOf(plan)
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

  // Stored in UTC: shown at his own clock, as every time on a card is.
  const time = plan.triggered_at === null ? null : clockTime(nowIsoWithOffset(new Date(plan.triggered_at)))
  return (
    <>
      {slot === 'awaiting'
        ? <Button size="sm" variant="secondary" disabled={busy} data-plan-trigger onClick={() => { void press() }}>{words.press}</Button>
        : <>{time !== null && <span className={styles.stamp} data-plan-triggered>{words.stamped(time)}</span>}<SendButton plan={plan} /></>}
      {undo !== null && time !== null && createPortal(
        <div className={strip.strip} data-trigger-strip>
          <p className={strip.text} role="status">{words.strip(time, secondsLeft(undo.endsAt, now))}</p>
          <Button variant="primary" size="sm" onClick={() => { void takeBack() }}>{words.undo}</Button>
          <Button variant="ghost" size="sm" aria-label={words.dismiss} onClick={() => { setUndo(null) }}>×</Button>
        </div>,
        document.body,
      )}
    </>
  )
}
