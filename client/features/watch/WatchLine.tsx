import type { DayWatchView } from '../../../shared/watch/view.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { WATCH_WORDS } from './locale/index.ts'
import { watchLineOf } from './watchLine.ts'
import styles from './Watch.module.css'

/**
 * **«دیده‌بانی: 09:31–15:10 · کامل»** — was the journal watching this day (WATCH-1, D-955). One quiet line under the
 * day's date, every market day from his first watched one; a missed day says «نبود» instead of nothing. What it says is
 * `watchLineOf`'s; this draws it.
 */
export function WatchLine({ watch }: { watch: DayWatchView | null | undefined }) {
  const words = useWords(WATCH_WORDS)
  const line = watchLineOf(watch)
  if (line === null) return null
  return (
    <p className={styles.watch} data-day-watch={line.verdict}>
      {words.line(line.span, words.verdict[line.verdict])}
    </p>
  )
}
