import { useEffect, useState } from 'react'

import type { PlanGateAnswer } from '../../../shared/executor/plan-gates.ts'
import type { PlanDraft } from '../../../shared/schemas/plan-draft.ts'
import { readExecutorAccount, readPlanGates } from './api.ts'

/** How long the form waits after a keystroke before asking: one read per pause in his typing, not per character. */
export const PLAN_GATES_PAUSE_MS = 300

/** The answer held, and whether it is about the plan on screen. */
export interface PlanGatesRead {
  /** `null` until the first answer, and after a read that failed. An older draft's answer stands while the new one is asked. */
  readonly answer: PlanGateAnswer | null
  /**
   * **The read for the draft on screen has come back** — with an answer, or failed (FAST-PLAN-1, D-1211). Until then `answer` is
   * of the plan as it was a moment ago: right after a target is pasted, of a plan with none. The form's rows may show that
   * older answer; the fast plan decides nothing on it.
   */
  readonly settled: boolean
}

/**
 * **The plan form's rows, as he types** (PLAN-2 item 3, D-765): the same S1–S6 the send dialog judges, re-read after
 * every change once he pauses. A read of the journal's own server, which reads the guard's last judging — never
 * MetaTrader. `null` until the first answer, and after a read that failed: the form then says nothing of its own here.
 * A change aborts the read in flight, so an older answer never lands over a newer draft.
 */
export function usePlanGates(draft: PlanDraft | null): PlanGatesRead {
  const [held, setHeld] = useState<{ key: string; value: PlanGateAnswer | null } | null>(null)
  const key = draft === null ? null : JSON.stringify(draft)

  useEffect(() => {
    if (key === null) return
    const body = JSON.parse(key) as PlanDraft
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      readPlanGates(body, controller.signal).then(
        (value) => { setHeld({ key, value }) },
        () => { if (!controller.signal.aborted) setHeld({ key, value: null }) },
      )
    }, PLAN_GATES_PAUSE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [key])

  // The answer of an older draft still stands while the new one is asked — it is replaced, never shown blank.
  return key === null ? { answer: null, settled: true } : { answer: held?.value ?? null, settled: held?.key === key }
}

/**
 * **Whether this account sends plans from the journal** — «اجرای پلن از ژورنال» (FAST-PLAN-1, D-1214), for the fast plan's last press
 * to say what it does: a send, or a save. Read once as the slides open; off while unread, as the card's own button is.
 */
export function useSendsFromJournal(accountId: string): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const abort = new AbortController()
    setOn(false)
    readExecutorAccount(accountId, abort.signal).then((view) => { setOn(view.executor_enabled === 1) }, () => { setOn(false) })
    return () => { abort.abort() }
  }, [accountId])
  return on
}
