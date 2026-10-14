import type { NewsDay } from '../../../shared/news/news-days.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { NEWS_DAY_WORDS } from './locale/index.ts'
import { newsLines } from './newsDay.ts'
import styles from './NewsDay.module.css'

/** A news day's mark, in words: how many releases, the badge, and the tooltip — one line per release. */
export interface NewsMark {
  readonly count: number
  readonly badge: string
  readonly title: string
}

/** Tooltip lines are joined by a line break; a code point, so no tool that writes this file can mangle an escape. */
const LINE_BREAK = String.fromCharCode(10)

/**
 * The words of a day's news mark, or null on a day that is not a news day — or whose calendar is unknown. One source
 * for the caption's badge and the tab's label and tooltip, so the two can never count differently.
 */
export function useNewsMark(): (day: NewsDay | undefined) => NewsMark | null {
  const words = useWords(NEWS_DAY_WORDS)
  return (day) => {
    const lines = newsLines(day)
    if (lines.length === 0) return null
    return {
      count: lines.length,
      badge: words.badge(lines.length),
      title: lines.map((line) => words.tooltip(line.local, line.name, line.currency, line.broker)).join(LINE_BREAK),
    }
  }
}

/**
 * **«خبر» beside a date** (WRAP-2 item 2a) — on the day's caption. «خبر ×2» when more than one release; the tooltip lists
 * each at his time, the broker's beside it. Nothing at all on a day that is not a news day, or whose calendar is unknown.
 */
export function NewsBadge({ day }: { day: NewsDay | undefined }) {
  const mark = useNewsMark()(day)
  if (mark === null) return null
  return (
    <span className={styles.badge} data-news-badge={mark.count} title={mark.title}>
      {mark.badge}
    </span>
  )
}
