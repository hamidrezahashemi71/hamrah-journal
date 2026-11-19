import { useWords } from '../../app/locale/useWords.ts'
import { usePlanExecutor } from '../plan-executor/PlanExecutorContext.tsx'
import { PLAN_SWEEP_WORDS } from './locale/index.ts'
import styles from './SweepNote.module.css'

/**
 * **«خودکار کنار گذاشته شد»** (PLAN-SWEEP item 2) — on a plan the morning sweep's AUTO mode decided at the turn
 * of the day, under the withdrawal's or the mark's own line: it says the system did it. Nothing for his own answer in
 * the dialog — that was his press, like any other. The sweep retired with UX-11 item 14 (D-1030); its rows did not.
 */
export function SweepNote({ cardId }: { cardId: string }) {
  const words = useWords(PLAN_SWEEP_WORDS)
  const sweep = usePlanExecutor().sweepOf(cardId)
  if (sweep?.actor !== 'system' || sweep.choice === 'KEPT') return null
  return <p className={styles.note} data-sweep-note={sweep.choice}>{words.auto[sweep.choice]}</p>
}
