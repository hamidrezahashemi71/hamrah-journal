import { useState } from 'react'

import { ticketNumber } from '../../../shared/schemas/primitives.ts'
import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { clockTime, clockTimeSeconds } from '../cards/time.ts'
import { reopenPlan } from './api.ts'
import { PLAN_CLOSURE_WORDS } from './locale/index.ts'
import styles from './PlanClosure.module.css'

/**
 * **How a plan closed, on the plan itself** (day 23B-5, spec §6, D-359). Withdrawn by him: when, and "Reopen" — his
 * undo, since a withdrawal is reversible and so asks no confirmation. Closed by MetaTrader: the order, its state and the
 * broker's stamp of its end — evidence, with nothing to undo. A failed reopen keeps the line and says why.
 */
export function ClosureLine({ closure, onChanged }: { closure: PlanClosure; onChanged: () => void }) {
  const words = useWords(PLAN_CLOSURE_WORDS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (closure.source === 'BROKER') {
    return (
      <p className={styles.line} data-plan-closure="BROKER">
        {words.byBroker(ticketNumber(closure.order_ticket), words.ended[closure.order_state], clockTimeSeconds(closure.broker_time))}
      </p>
    )
  }

  const reopen = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      await reopenPlan(closure.card_id)
      onChanged()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p className={styles.line} data-plan-closure="WITHDRAWN">
        <span>{words.withdrawn(clockTime(closure.closed_at))}</span>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => { void reopen() }}>{words.reopen}</Button>
      </p>
      {error !== null && <p className={styles.error} role="alert">{error}</p>}
    </>
  )
}
