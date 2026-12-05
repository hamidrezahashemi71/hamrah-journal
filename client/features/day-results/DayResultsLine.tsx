import type { ReactNode } from 'react'

import { ltr } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { useSideColumnFits } from '../side-column/index.ts'
import { useDayResults } from './api.ts'
import { DAY_RESULTS_WORDS } from './locale/index.ts'
import type en from './locale/en.ts'
import { narrowOf, type Narrow } from './view.ts'
import styles from './DayResults.module.css'

/**
 * **The day's results at a narrow width** (DAY-STATS-1 C3, point 7; D-1159): on a PAST day, in «وضعیت روز»'s reserved row,
 * only while the side column is not drawn (with it drawn the box is beside the day, and the row stays blank) — «11 معامله
 * 5 برد 6 باخت −1.42R»: plain faint text, no colour, no button, no tooltip, no state, no storage (the plan's §2.3, the
 * ruled line and nothing more). Nothing on a day with no #trade. The host mounts it only where `dayResultsPlace` says
 * `past`; it reads the day's results only while the column is not drawn — C1's answer, the box's own read.
 */
export function DayResultsLine({ accountId, day }: { accountId: string; day: string }) {
  const { fits } = useSideColumnFits()
  const words = useWords(DAY_RESULTS_WORDS)
  const read = useDayResults(accountId, day, !fits)
  const narrow = fits || read.data === null ? null : narrowOf(read.data)
  return narrow === null ? null : <span className={styles.narrow} data-day-results-narrow><NarrowPairs narrow={narrow} words={words} /></span>
}

/** The line's words: the trades, W · L and the net R when every closed trade has one — each figure isolated, none toned. */
export function NarrowPairs({ narrow, words }: { narrow: Narrow; words: Words<typeof en> }) {
  const pairs: [string, ReactNode][] = [
    ['trades', words.trades(ltr(String(narrow.trades)))],
    ['wins', words.wins(ltr(String(narrow.wins)))],
    ['losses', words.losses(ltr(String(narrow.losses)))],
  ]
  if (narrow.r !== null) pairs.push(['r', ltr(narrow.r)])
  return <>{pairs.map(([key, pair], index) => <span key={key}>{index === 0 ? '' : ' '}{pair}</span>)}</>
}
