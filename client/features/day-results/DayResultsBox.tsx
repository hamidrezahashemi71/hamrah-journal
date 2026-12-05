import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { Icon } from '../../design/icons/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { readOpen, SideBox, writeOpen } from '../side-column/index.ts'
import { useDayResults } from './api.ts'
import { DAY_RESULTS_OPEN_KEY } from './folds.ts'
import { DAY_RESULTS_WORDS } from './locale/index.ts'
import { useResultsView } from './moneyHidden.ts'
import { ResultLines } from './ResultLines.tsx'
import { RailFigure, railLabelOf } from './ResultsRail.tsx'
import type { Rail } from './view.ts'
import styles from './DayResults.module.css'

/**
 * **«کارنامهٔ روز» — a day's own results, in the position feed's slot** (DAY-STATS-1 C2, D-1158; ruled 2026-11-25 17:30):
 * on a past day, and on today once ended and flat (`dayResultsPlace`, the host's). Every figure is C1's answer — «آمار»'s
 * own functions over that one day (D-1155) — placed by `dayResultsView`; nothing is counted here. Its money follows the
 * balance's own veil and fails closed (`useResultsView`): hidden, the net's R alone and the change against the day's start.
 * Folded, the rail: the chart drawing and the day's net R in its ink, «R» under it — only when every closed trade has an R.
 */
export function DayResultsBox({ accountId, day, onGo }: { accountId: string; day: string; onGo: (cardId: string) => void }) {
  const words = useWords(DAY_RESULTS_WORDS)
  const common = useWords(COMMON_WORDS)
  const read = useDayResults(accountId, day, true)
  const [open, setOpen] = useState(() => readOpen(DAY_RESULTS_OPEN_KEY, () => window.localStorage))
  const toggle = (next: boolean): void => {
    writeOpen(DAY_RESULTS_OPEN_KEY, () => window.localStorage, next)
    setOpen(next)
  }
  const results = read.data
  const { veiled, view } = useResultsView(accountId, results)
  const rail: Rail = view?.rail ?? { shows: 'none' }
  return (
    <SideBox
      marker="data-day-results"
      title={words.title}
      closeLabel={words.close}
      railLabel={railLabelOf(rail, words)}
      railIcon={<Icon name="chart" size="bar" />}
      railCount={<RailFigure rail={rail} />}
      open={open}
      onToggle={toggle}
    >
      <div className={styles.body} data-day-results-money={veiled ? 'hidden' : 'shown'}>
        {read.error !== null ? (
          <p className={styles.quiet} role="alert">
            {words.loadError}{' '}
            <Button variant="ghost" size="sm" onClick={read.reload}>{common.tryAgain}</Button>
          </p>
        ) : view === null || results === null ? (
          <p className={styles.quiet}>{common.loading}</p>
        ) : (
          <ResultLines lines={view.lines} currency={results.currency} words={words} onGo={onGo} />
        )}
      </div>
    </SideBox>
  )
}
