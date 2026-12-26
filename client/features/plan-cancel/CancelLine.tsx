import { useState } from 'react'

import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { useCardFormSupply } from '../cards/CardFormSupply.ts'
import { EditConditionsDialog } from '../plan-executor/EditConditionsDialog.tsx'
import { PLAN_EXECUTOR_WORDS } from '../plan-executor/locale/index.ts'
import { usePlanExecutor } from '../plan-executor/PlanExecutorContext.tsx'
import { cancelLineOf, mismatchOf } from './line.ts'
import { PLAN_CANCEL_WORDS } from './locale/index.ts'
import styles from './PlanCancel.module.css'

/**
 * **«لغو ساختاری» among the plan's figures** (PLAN-CANCEL-1A, his item 3) — one quiet line, «لغو ساختاری: لمس 3560.00 · تا
 * 13:00 بروکر», and his reason under it, fainter. After a fill it stays, as what the plan said (his item 7). Nothing at all
 * on a plan with neither a level nor an expiry.
 */
export function CancelLine({ card, instruments }: { readonly card: Card; readonly instruments: readonly Instrument[] }) {
  const words = useWords(PLAN_CANCEL_WORDS)
  const line = cancelLineOf(card, definitionFor(instruments, card.symbol)?.price_scale ?? null, words)
  if (line === null) return null
  return (
    <div data-plan-cancel-line>
      <p className={styles.line} dir="auto">{line}</p>
      {card.structural_cancel_reason !== null && <p className={styles.reason} dir="auto">{card.structural_cancel_reason}</p>}
    </div>
  )
}

/**
 * **Under the order's line: what its live order does not carry, and a cancel already spent** (PLAN-CANCEL-1A, his item 5;
 * data-integrity-reviewer's M2) — in the card's closure slot, beside `ExecutorLine`.
 *
 * - **A live order that lacks the plan's level or «ساعت انقضا», changed on the plan after the order was sent**: one line
 *   saying so, and item 11's one press — «تغییر شرط‌های لغو», the dialog opened on the plan's values. Nothing is sent by
 *   itself (D-388); a value he changed in the send dialog on purpose is not nagged about, since the plan was not edited
 *   after it. A two-target send's halves are told the same with no press: `ExecutorLine` says what to do instead (D-1239).
 * - **An open plan whose structural cancel was touched once**: the engine keeps one touch per plan (D-860), so after his
 *   «باز کردن دوباره» or an edit of the level, nothing watches it — said, never implied.
 */
export function CancelNotes({ plan, fired, open }: { readonly plan: Card; readonly fired: readonly PlanConditionEvent[]; readonly open: boolean }) {
  const words = useWords(PLAN_CANCEL_WORDS)
  const executor = useWords(PLAN_EXECUTOR_WORDS)
  const { ordersOf } = usePlanExecutor()
  const [editing, setEditing] = useState(false)
  const scale = definitionFor(useCardFormSupply().instruments, plan.symbol)?.price_scale ?? null
  const mismatch = mismatchOf(plan, ordersOf(plan.id), scale, words)
  const spent = open && fired.some((event) => event.condition === 'STRUCTURAL_CANCEL') && plan.structural_cancel_price_scaled !== null
  if (mismatch === null && !spent) return null
  return (
    <>
      {mismatch !== null && (
        <p className={styles.mismatch} data-plan-cancel-mismatch>
          <span dir="auto">{mismatch.text}</span>
          {mismatch.order.part === null && <Button size="sm" variant="ghost" data-plan-cancel-change onClick={() => { setEditing(true) }}>{executor.edit.open}</Button>}
        </p>
      )}
      {spent && <p className={styles.line} data-plan-cancel-spent>{words.card.spent}</p>}
      {editing && mismatch !== null && <EditConditionsDialog plan={plan} order={mismatch.order} initial={mismatch.draft} onClose={() => { setEditing(false) }} />}
    </>
  )
}
