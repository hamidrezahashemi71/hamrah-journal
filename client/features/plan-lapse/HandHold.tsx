import { useState } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { nowIsoWithOffset } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Tooltip, useToast } from '../../design/index.ts'
import { clockTime } from '../cards/time.ts'
import { usePlanExecutor } from '../plan-executor/PlanExecutorContext.tsx'
import { holdByHand, releaseHandHold } from './api.ts'
import { PLAN_LAPSE_WORDS } from './locale/index.ts'
import styles from './HandHold.module.css'

/**
 * **«دستی گذاشتم» — a plan he placed by hand in MetaTrader, held open** (UX-11A2, the reviewer's M4 on the lapse rule; his
 * answer of 2026-11-19: hold only; D-1037). In the plan's body, beside the closure control: one ghost press holds it to
 * its trading day's end, so his hand-placed order's fill can still reach it — as an open plan's does, by the sync's match
 * on his confirm or the one press on the recorded trade (nothing links by itself). Held, one quiet line with its minute
 * and «برداشتن», which lets the rule close it again (its minutes running from the release). Not on a plan holding a
 * MetaTrader ticket — the broker's state closes that one.
 *
 * **«برداشتن» is drawn wherever a hold still stands** (D-1276, the owner's answer of 2026-12-28): on a plan the sync has linked too, and
 * — `StandingHold`, under how it ended — on one put aside, expired, lapsed or missed. A standing hold refuses the send of the plan and
 * of its either/or alternatives (D-1274), so its way out is never missing. There the lapse rule has no say: the line says the mark alone.
 * Every press undoes the other, so neither asks first (rule 6); a
 * refusal is the server's sentence in a toast (D-818).
 */
export function HandHold({ plan }: { readonly plan: Card }) {
  return <Hold plan={plan} ended={false} />
}

/** The hold of a plan that ended with it standing — its line and «برداشتن», nothing when none stands. */
export function StandingHold({ plan }: { readonly plan: Card }) {
  const { handHoldOf } = usePlanExecutor()
  return handHoldOf(plan.id)?.released_at === null ? <p className={styles.standing}><Hold plan={plan} ended /></p> : null
}

function Hold({ plan, ended }: { readonly plan: Card; readonly ended: boolean }) {
  const words = useWords(PLAN_LAPSE_WORDS)
  const { handHoldOf } = usePlanExecutor()
  const say = useToast()
  const [busy, setBusy] = useState(false)
  const hold = handHoldOf(plan.id)
  const held = hold !== null && hold.released_at === null

  // A linked plan is the broker's to close: its hold can be taken off, never put on.
  if (!held && plan.mt5_ticket !== null) return null

  const press = async (write: (cardId: string) => Promise<void>): Promise<void> => {
    setBusy(true)
    try {
      await write(plan.id)
    } catch (cause) {
      say({ key: `hand-hold-${plan.id}`, tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }

  if (!held) {
    return (
      <Tooltip text={words.holdName}>
        <Button size="sm" variant="ghost" aria-label={words.holdName} disabled={busy} data-hand-hold="off" onClick={() => { void press(holdByHand) }}>{words.hold}</Button>
      </Tooltip>
    )
  }
  // Stored in UTC: shown at his own clock, as every time on a card is.
  const time = clockTime(nowIsoWithOffset(new Date(hold.held_at)))
  const lapses = plan.mt5_ticket === null && !ended
  const releaseName = lapses ? words.releaseName : words.standingReleaseName
  return (
    <span className={styles.held} data-hand-hold="on">
      <span>{lapses ? words.held(time) : words.standing(time)}</span>
      <Tooltip text={releaseName}>
        <Button size="sm" variant="ghost" aria-label={releaseName} disabled={busy} data-hand-release onClick={() => { void press(releaseHandHold) }}>{words.release}</Button>
      </Tooltip>
    </span>
  )
}
