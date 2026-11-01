import { useWords } from '../../app/locale/useWords.ts'
import { useBreakout } from './breakouts.ts'
import { outcomeText } from './line.ts'
import { BREAKOUT_WORDS } from './locale/index.ts'
import styles from './Breakouts.module.css'

/**
 * **What price did after a #plan, as a quiet badge** (BRK-2, D-876) — stamped once its broker day is over, written
 * silently: no colour (profit's and loss's alone, D-031), no control, nothing that asks (the brief; S5). Absent until
 * then, and on a plan that is never stamped.
 */
export function OutcomeBadge({ cardId }: { cardId: string }) {
  const words = useWords(BREAKOUT_WORDS)
  const snapshot = useBreakout(cardId)
  const text = outcomeText(snapshot, words)
  if (text === null) return null
  return (
    <p className={styles.line}>
      <span className={styles.outcome} dir="auto" data-breakout-outcome={snapshot?.brk_outcome}>{text}</span>
    </p>
  )
}
