import { useWords } from '../../app/locale/useWords.ts'
import { useBreakout } from './breakouts.ts'
import { breakoutLine } from './line.ts'
import { BREAKOUT_WORDS } from './locale/index.ts'
import styles from './Breakouts.module.css'

/**
 * **A #plan's or #trade's breakout snapshot, as one read-only line** (BRK-1, D-873) — no control, no colour, nothing
 * that asks (the brief; S5). Absent while the snapshot is pending, and on a card from before BRK-1, which has none.
 */
export function BreakoutLine({ cardId }: { cardId: string }) {
  const words = useWords(BREAKOUT_WORDS)
  const line = breakoutLine(useBreakout(cardId), words)
  if (line === null) return null
  return <p className={styles.line} dir="auto" data-breakout-line>{line}</p>
}
