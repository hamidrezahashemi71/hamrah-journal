import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { conditionLine } from './lines.ts'
import { PLAN_CONDITIONS_WORDS } from './locale/index.ts'
import styles from './PlanConditions.module.css'

/**
 * **What a #plan's rules met, on its card** (SIG-A engine, D-860) — one calm line per rule that fired, in the order they
 * fired, under «قواعد اجرا». Read, never acted on: no button, no colour, nothing over the card (S5).
 */
export function ConditionLines({ events }: { events: readonly PlanConditionEvent[] }) {
  const words = useWords(PLAN_CONDITIONS_WORDS)
  if (events.length === 0) return null
  return (
    <div className={styles.lines} data-plan-conditions>
      {events.map((event) => <p key={event.id} className={styles.line} data-plan-condition={event.condition}>{conditionLine(event, words)}</p>)}
    </div>
  )
}
