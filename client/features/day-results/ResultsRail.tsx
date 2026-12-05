import { ltrPlain } from '../../app/locale/isolate.ts'
import type { Words } from '../../app/locale/words.ts'
import type en from './locale/en.ts'
import type { Rail } from './view.ts'
import styles from './DayResults.module.css'

type ResultWords = Words<typeof en>

/**
 * **The folded rail of «کارنامهٔ روز»** (DAY-STATS-1 §2.2, §11 decided A; D-1158) — its name, and its one figure: the day's
 * net R in its ink, «R» faint on its own line under it. No money ever (it does not fit 30 px, and it is the one figure
 * the hidden form keeps); no figure unless every closed trade has an R — the name then says how many do.
 */
export function railLabelOf(rail: Rail, words: ResultWords): string {
  if (rail.shows === 'r') return words.rail(ltrPlain(rail.label))
  if (rail.shows === 'partial') return words.railPartial(String(rail.partial.n), String(rail.partial.of))
  return words.railNone
}

export function RailFigure({ rail }: { rail: Rail }) {
  if (rail.shows !== 'r') return null
  const { tone, text } = rail.figure
  return (
    <span className={styles.railFigure} data-day-results-rail={tone}>
      <bdi dir="ltr" className={tone === 'plain' ? undefined : styles[tone]}>{text}</bdi>
      <span className={styles.railUnit}>R</span>
    </span>
  )
}
