import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { withdrawPlan } from './api.ts'
import { PLAN_CLOSURE_WORDS } from './locale/index.ts'

/**
 * **"I withdrew this plan"** (day 23B-5, spec §6) — on an open plan that holds no order; a plan holding one is closed by
 * MetaTrader's own order state, through the sync. Quiet (`ghost`), beside "Record the trade": the other way an open
 * plan ends. Reversible ("Reopen"), so no confirmation; a refusal is shown in a toast (D-818), not swallowed.
 */
export function WithdrawButton({ cardId, onChanged }: { cardId: string; onChanged: () => void }) {
  const words = useWords(PLAN_CLOSURE_WORDS)
  const [busy, setBusy] = useState(false)
  const say = useToast()

  const withdraw = async (): Promise<void> => {
    setBusy(true)
    try {
      await withdrawPlan(cardId)
      onChanged()
    } catch (cause) {
      say({ key: `plan-closure-${cardId}`, tone: 'error', text: cause instanceof Error ? cause.message : String(cause) })
    } finally {
      setBusy(false)
    }
  }
  return <Button size="sm" variant="ghost" disabled={busy} onClick={() => { void withdraw() }}>{words.withdraw}</Button>
}
