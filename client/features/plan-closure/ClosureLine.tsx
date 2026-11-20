import { useState } from 'react'

import { lapseCauseOf } from '../../../shared/plan-lapse.ts'
import { ticketNumber } from '../../../shared/schemas/primitives.ts'
import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { clockTime, clockTimeSeconds } from '../cards/time.ts'
import { usePlanExecutor } from '../plan-executor/PlanExecutorContext.tsx'
import { reopenPlan } from './api.ts'
import { PLAN_CLOSURE_WORDS } from './locale/index.ts'
import styles from './PlanClosure.module.css'

/**
 * **How a plan closed, on the plan itself** (day 23B-5, spec §6, D-359). Withdrawn by him, expired, or closed by itself
 * (UX-11A1, D-1029): when, and "Reopen" — his undo, since none of the three carries evidence and so asks no
 * confirmation. Closed by MetaTrader: the order, its state and the broker's stamp of its end — evidence, with nothing to
 * undo. A failed reopen keeps the line and says why in a toast (D-818).
 */
export function ClosureLine({ closure, onChanged }: { closure: PlanClosure; onChanged: () => void }) {
  const words = useWords(PLAN_CLOSURE_WORDS)
  const [busy, setBusy] = useState(false)
  const say = useToast()
  const orders = usePlanExecutor().ordersOf(closure.card_id)

  if (closure.source === 'BROKER') {
    return (
      <p className={styles.line} data-plan-closure="BROKER">
        {words.byBroker(ticketNumber(closure.order_ticket), closure.order_state, clockTimeSeconds(closure.broker_time))}
      </p>
    )
  }

  const reopen = async (): Promise<void> => {
    setBusy(true)
    try {
      await reopenPlan(closure.card_id)
      onChanged()
    } catch (cause) {
      say({ key: `plan-closure-${closure.card_id}`, tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }
  const time = clockTime(closure.closed_at)
  // A plan that closed by itself says why, from its own orders (UX-11 item 14(v)) — never stored, the ledger is the record.
  const said = closure.source === 'LAPSED' ? words.lapsed[lapseCauseOf(orders)](time)
    : { WITHDRAWN: words.withdrawn, EXPIRED: words.expired, STRUCTURAL: words.structural }[closure.source](time)
  return (
    <p className={styles.line} data-plan-closure={closure.source}>
      <span>{said}</span>
      <Button variant="ghost" size="sm" disabled={busy} data-plan-reopen onClick={() => { void reopen() }}>{words.reopen}</Button>
    </p>
  )
}
