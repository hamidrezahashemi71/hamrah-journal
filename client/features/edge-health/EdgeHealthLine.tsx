import { useWords } from '../../app/locale/useWords.ts'
import { useEdgeHealth } from './api.ts'
import { healthLines } from './lines.ts'
import { EDGE_HEALTH_WORDS } from './locale/index.ts'
import styles from './EdgeHealth.module.css'

/**
 * **«سلامت لبه 60 روز: …» and the week's execution gap, under the news in the day's header** (SIG-C, D-889) — today's tab
 * only, read-only, no control and no colour that calls (S5). Nothing before the first weekly run: absent, never guessed.
 * The header's last row, so nothing above it moves when it appears (BUG-2's fixed rows).
 */
export function EdgeHealthLine({ accountId }: { accountId: string }) {
  const words = useWords(EDGE_HEALTH_WORDS)
  const lines = healthLines(useEdgeHealth(accountId, true).data, words)
  if (lines === null) return null
  return (
    <div className={styles.lines} data-edge-health={lines.few ? 'few' : 'enough'}>
      <p className={lines.few ? styles.few : undefined} dir="auto">{lines.health}</p>
      {lines.week !== null && <p dir="auto" data-edge-week>{lines.week}</p>}
    </div>
  )
}
