import { useEffect, useState } from 'react'

import type { PlanGateAnswer } from '../../../shared/executor/plan-gates.ts'
import type { PlanDraft } from '../../../shared/schemas/plan-draft.ts'
import { readPlanGates } from './api.ts'

/** How long the form waits after a keystroke before asking: one read per pause in his typing, not per character. */
export const PLAN_GATES_PAUSE_MS = 300

/**
 * **The plan form's rows, as he types** (PLAN-2 item 3, D-765): the same S1–S6 the send dialog judges, re-read after
 * every change once he pauses. A read of the journal's own server, which reads the guard's last judging — never
 * MetaTrader. `null` until the first answer, and after a read that failed: the form then says nothing of its own here.
 * A change aborts the read in flight, so an older answer never lands over a newer draft.
 */
export function usePlanGates(draft: PlanDraft | null): PlanGateAnswer | null {
  const [answer, setAnswer] = useState<{ key: string; value: PlanGateAnswer } | null>(null)
  const key = draft === null ? null : JSON.stringify(draft)

  useEffect(() => {
    if (key === null) return
    const body = JSON.parse(key) as PlanDraft
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      readPlanGates(body, controller.signal).then(
        (value) => { setAnswer({ key, value }) },
        () => { if (!controller.signal.aborted) setAnswer(null) },
      )
    }, PLAN_GATES_PAUSE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [key])

  // The answer of an older draft still stands while the new one is asked — it is replaced, never shown blank.
  return key === null ? null : (answer?.value ?? null)
}
