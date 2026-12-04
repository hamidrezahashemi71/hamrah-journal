import { useWords } from '../../app/locale/useWords.ts'
import { tradeGapLine } from './lines.ts'
import { EDGE_HEALTH_WORDS } from './locale/index.ts'
import { useReconciliation } from './reconciliations.ts'
import styles from './EdgeHealth.module.css'

/**
 * **A #trade taken from a shadow signal: the backtest's walk of that signal, and the gap** (SIG-C, D-889) — one read-only
 * line on the trade's own view, under its breakout line; absent on every other trade, and until the weekly pass has
 * reconciled it. Its figures each in their own isolate (GUARD-BOX-1 C1, D-1139), its sentence and separators as §107's.
 */
export function TradeGapLine({ cardId, currency }: { cardId: string; currency: string }) {
  const words = useWords(EDGE_HEALTH_WORDS)
  const line = tradeGapLine(useReconciliation(cardId), currency, words)
  if (line === null) return null
  return <p className={styles.line} dir="auto" data-trade-gap>{line}</p>
}
