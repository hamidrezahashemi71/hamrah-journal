import type { SearchItem } from '../../../shared/schemas/search.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { clockTime } from '../cards/index.ts'
import { jalaliDayLabel } from '../journal/index.ts'
import { SEARCH_WORDS } from './locale/index.ts'
import { runsOf, stateWordOf, type RowDate } from './results.ts'
import styles from './Search.module.css'

/**
 * **One result** (SEARCH-1 D9, D11, D12 — his row A, two lines; D-1177): a link to its landing address (a middle click
 * opens a tab), one Tab stop of the list's roving one. The first line — the day with its Jalali name (or «روز بازی» under
 * the veil), the time, the ref, the symbol, the tags, a state in words; the figures each isolated left to right
 * (BIDI-1), each isolate inside a plain `<span>` of the line's own direction — the line's «·» is that span's `::before`,
 * so in Farsi it falls between two parts and never on an isolate's far side (UX-14, D-1201).
 * The second — the snippet, each match `<mark>`ed: semibold primary ink with an underline, never a colour alone.
 * No money: a row shows his words, never a figure the journal computes (D13).
 */
export function ResultRow({ item, date, href, timed, current }: {
  item: SearchItem
  date: RowDate
  href: string
  /** Whether its instant is a time he would read — a card's (a review, a lesson, a task and a play carry none). */
  timed: boolean
  /** The list's one Tab stop (D9). */
  current: boolean
}) {
  const words = useWords(SEARCH_WORDS)
  const state = stateWordOf(item)
  const stateText = state === null ? null : state === 'RETIRED' ? words.retired : words.states[state]
  return (
    <li>
      <a className={styles.row} href={href} tabIndex={current ? 0 : -1} data-search-row={item.id}>
        <span className={styles.meta} data-search-meta>
          {date === 'played' && <span data-search-day>{words.playedDay}</span>}
          {date !== null && date !== 'played' && <span data-search-day><bdi dir="ltr">{date.day}</bdi> · {jalaliDayLabel(date.day)}</span>}
          {timed && item.at !== null && <span><bdi dir="ltr" data-search-time>{clockTime(item.at)}</bdi></span>}
          {item.ref !== null && <span><bdi dir="ltr" data-search-ref>{item.ref}</bdi></span>}
          {item.symbol !== null && <span><bdi dir="ltr">{item.symbol}</bdi></span>}
          {item.tags.map((tag, at) => <span key={at}><bdi dir="auto" data-search-tag>#{tag}</bdi></span>)}
          {stateText !== null && <span data-search-state>{stateText}</span>}
        </span>
        {item.text !== '' && (
          <span className={styles.snippet} dir="auto" data-search-snippet>
            {runsOf(item.text, item.marks).map((run, at) => (run.marked ? <mark key={at}>{run.text}</mark> : <span key={at}>{run.text}</span>))}
          </span>
        )}
      </a>
    </li>
  )
}
