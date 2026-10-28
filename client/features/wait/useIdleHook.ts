import { useEffect, useRef, useState } from 'react'

import { useResource } from '../../app/useResource.ts'
import { useDayGuard } from '../live-guard/dayGuard.tsx'
import { readOpenPlans } from '../open-plans/api.ts'
import { sessionLines } from '../sessions/sessionLines.ts'
import { IDLE_START, stepIdle } from './idle.ts'

const NO_NOTES = new Map()

/**
 * **The box's one behaviour hook, stepped once a minute** (WAIT-1 item 3, D-789): `idle.ts` decides; this reads its
 * three signals — the guard's open positions on this account, his pending plans, an active session — and opens or folds
 * the box. Today's view only: on a past day it never steps. Answers whether the idle line is showing (until he folds).
 */
export function useIdleHook(accountId: string, live: boolean, now: number, on: { onExpand: () => void; onFold: () => void }): boolean {
  const guard = useDayGuard()
  const status = guard?.alerts.data?.guard
  const openPositions = live && status?.state === 'watching' && status.account_id === accountId ? (status.open_positions ?? null) : null
  // Re-read each minute with the step: a plan saved or closed is seen within one.
  const plans = useResource((signal) => (live ? readOpenPlans(accountId, signal) : Promise.resolve(null)), [accountId, live ? now : 0])
  const planPending = plans.data === null ? null : plans.data.length > 0
  const { closed, lines } = sessionLines(now, NO_NOTES)
  const sessionActive = !closed && lines.some((line) => line.session.state === 'active')

  const state = useRef(IDLE_START)
  const [shown, setShown] = useState(false)
  const handlers = useRef(on)
  handlers.current = on

  useEffect(() => {
    if (!live) return
    const step = stepIdle(state.current, { openPositions, planPending, sessionActive, now })
    state.current = step.state
    if (step.expand) { setShown(true); handlers.current.onExpand() }
    if (step.fold) { setShown(false); handlers.current.onFold() }
  }, [live, openPositions, planPending, sessionActive, now])

  return shown
}
