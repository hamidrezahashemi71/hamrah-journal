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
 * MetaTrader ticket — the broker's state closes that one. Every press undoes the other, so neither asks first (rule 6); a
 * refusal is the server's sentence in a toast (D-818).
 */
export function HandHold({ plan }: { readonly plan: Card }) {
  const words = useWords(PLAN_LAPSE_WORDS)
  const { handHoldOf } = usePlanExecutor()
  const say = useToast()
  const [busy, setBusy] = useState(false)
  if (plan.mt5_ticket !== null) return null
  const hold = handHoldOf(plan.id)
  const held = hold !== null && hold.released_at === null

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
  return (
    <span className={styles.held} data-hand-hold="on">
      {/* Stored in UTC: shown at his own clock, as every time on a card is. */}
      <span>{words.held(clockTime(nowIsoWithOffset(new Date(hold.held_at))))}</span>
      <Tooltip text={words.releaseName}>
        <Button size="sm" variant="ghost" aria-label={words.releaseName} disabled={busy} data-hand-release onClick={() => { void press(releaseHandHold) }}>{words.release}</Button>
      </Tooltip>
    </span>
  )
}
