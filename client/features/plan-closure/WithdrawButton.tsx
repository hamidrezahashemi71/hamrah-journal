import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { withdrawPlan } from './api.ts'
import { PLAN_CLOSURE_WORDS } from './locale/index.ts'
import styles from './PlanClosure.module.css'

/**
 * **"I withdrew this plan"** (day 23B-5, spec §6) — on an open plan that holds no order; a plan holding one is closed by
 * MetaTrader's own order state, through the sync. Quiet (`ghost`), beside "Record the trade": the other way an open
 * plan ends. Reversible ("Reopen"), so no confirmation; a refusal is shown, not swallowed.
 */
export function WithdrawButton({ cardId, onChanged }: { cardId: string; onChanged: () => void }) {
  const words = useWords(PLAN_CLOSURE_WORDS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const withdraw = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await withdrawPlan(cardId)
      onChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => { void withdraw() }}>{words.withdraw}</Button>
      {error !== null && <span className={styles.error} role="alert">{error}</span>}
    </>
  )
}
