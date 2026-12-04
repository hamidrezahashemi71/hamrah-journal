import { ltr } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useEdgeHealth } from './api.ts'
import { healthLines } from './lines.ts'
import { EDGE_HEALTH_WORDS } from './locale/index.ts'
import type { Pair } from './pairs.ts'
import styles from './EdgeHealth.module.css'

/**
 * **«سلامت لبه 60 روز: …» and the week's execution gap, under the news in the day's header** (SIG-C, D-889) — today's tab
 * only, read-only, no control and no colour that calls (S5). Nothing before the first weekly run: absent, never guessed.
 * The header's last row, so nothing above it moves when it appears (BUG-2's fixed rows).
 *
 * Each line is pairs (GUARD-BOX-1 C1, D-1139; UI_DESIGN_SYSTEM §4 «The pair»): a name faint, its figure in the ordinary
 * ink and its own left-to-right isolate — so «−4.01R» keeps its minus and «9.78%» its sign's side in a Farsi line — with a
 * gap between pairs where §107 had « · »; the line wraps only between pairs.
 */
export function EdgeHealthLine({ accountId }: { accountId: string }) {
  const words = useWords(EDGE_HEALTH_WORDS)
  const lines = healthLines(useEdgeHealth(accountId, true).data, words)
  if (lines === null) return null
  return (
    <div className={styles.lines} data-edge-health={lines.few ? 'few' : 'enough'}>
      <p className={lines.few ? `${styles.pairs} ${styles.few}` : styles.pairs} data-edge-line="health">
        <Pairs pairs={lines.health} />
        {lines.few && <span className={styles.name}>{words.few}</span>}
      </p>
      {lines.week !== null && <p className={styles.pairs} data-edge-week><Pairs pairs={lines.week} /></p>}
    </div>
  )
}

/** The pairs of one line, in reading order; each one never breaks. */
export function Pairs({ pairs }: { pairs: readonly Pair[] }) {
  return pairs.map((pair, index) => {
    const figure = <span className={styles.figure} data-edge-figure>{ltr(pair.figure)}</span>
    const name = pair.name === '' ? null : <span className={styles.name}>{pair.name}</span>
    return (
      <span key={index} className={styles.pair}>
        {pair.order === 'figure-first' ? <>{figure}{name !== null && ' '}{name}</> : <>{name}{name !== null && ' '}{figure}</>}
      </span>
    )
  })
}
