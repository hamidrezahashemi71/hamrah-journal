import * as Tabs from '@radix-ui/react-tabs'
import type { ReactElement } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import { dayNumber, daysOfMonth, shortDayLabel } from './month.ts'
import type { NewsDay } from '../../../shared/news/news-days.ts'
import { useNewsMark } from '../news-day/NewsBadge.tsx'
import styles from './DayTabs.module.css'

/**
 * A tab for every calendar day of the month — not only the days with entries.
 *
 * The gaps are information in a journal: they are the days he did not log, and hiding them would
 * hide the thing worth noticing. So days with cards are bright and carry a count, empty days are
 * dim but still present and still selectable, and today is marked.
 *
 * **A real tablist, on `@radix-ui/react-tabs`** (12a, punch-list B1). The hand-rolled strip moved the
 * selection on an arrow but left focus behind on a tab that had just become `tabIndex={-1}`, had no
 * `Home`/`End`, and controlled no panel. It had been patched twice — the day-9 fix for a month with no
 * day selected, whose Tab stop had vanished, was the second — and was still broken on day 10. Radix
 * implements the WAI-ARIA contract whole, including the no-selection entry point, and is tested by its
 * authors against the screen readers this app never will be. `e2e/day-tabs.spec.ts` holds the contract.
 *
 * Choices on top of Radix's defaults, each a decision-log line: automatic activation (an arrow selects,
 * as it always did here); `loop={false}` (the month's ends stop, as they always did). Direction comes from
 * the `DirectionProvider` in `main.tsx`, so `←` is the next day in Farsi.
 *
 * The digit keys are not the strip's: `useCardKeymap` listens on the window, and Radix neither prevents
 * nor stops a key it does not map.
 */
const NO_NEWS: Readonly<Record<string, NewsDay>> = {}

interface DayTabsProps {
  month: string
  counts: Map<string, number>
  selected: string | null
  today: string
  /**
   * The month's counts have not arrived yet.
   *
   * Without this, a month in flight was pixel-identical to a month with nothing in it: `counts` is
   * an empty Map either way, so every tab drew as a blank day and then quietly filled in. "I have
   * not logged anything this month" and "the page has not loaded" are very different statements,
   * and the tabs were making the first one on no evidence.
   */
  loading?: boolean
  onSelect: (day: string) => void
  /** The month's news days (WRAP-2 item 2f): a news day's tab carries the amber top edge, its releases in the tooltip. */
  news?: Readonly<Record<string, NewsDay>>
  /**
   * What the selected day shows — one element, which becomes the tab panel the selected tab controls.
   * With no day selected there is no tab to control it, so it is rendered as it is.
   */
  children: ReactElement
}

export function DayTabs({ month, counts, selected, today, loading = false, onSelect, news = NO_NEWS, children }: DayTabsProps) {
  const days = daysOfMonth(month)
  const words = useWords(JOURNAL_WORDS).days
  const newsMark = useNewsMark()

  return (
    // `''` is Radix's "nothing selected": no day is a valid empty string, so no trigger matches it.
    <Tabs.Root value={selected ?? ''} onValueChange={onSelect} activationMode="automatic">
      <Tabs.List
        className={loading ? `${styles.tabs} ${styles.loading}` : styles.tabs}
        aria-label={words.label}
        // While the counts are in flight the strip says so rather than claiming every day is empty.
        aria-busy={loading}
        loop={false}
      >
        {days.map((day) => {
          const count = counts.get(day) ?? 0
          // A tab is a sixteenth of the column: «خبر ×2» does not fit beside the date, so the tab carries the day view's
          // own mark — the amber top edge — and the badge's words in its label and tooltip (D-567).
          const mark = newsMark(news[day])

          return (
            <Tabs.Trigger
              key={day}
              value={day}
              // "9 Sep, 1 card" — the label the row list already uses, and the right plural. The raw
              // ISO date read as digit soup, and every day announced "0 cards" or "1 cards".
              aria-label={mark === null ? words.tab(shortDayLabel(day), count) : `${words.tab(shortDayLabel(day), count)} · ${mark.badge}`}
              title={mark?.title}
              data-news-day={mark?.count}
              className={[
                styles.tab,
                count > 0 ? styles.written : styles.blank,
                day === selected ? styles.selected : '',
                day === today ? styles.today : '',
                mark === null ? '' : styles.news,
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span className="tabular">{dayNumber(day)}</span>
              {count > 0 && <span className={styles.count}>{count}</span>}
            </Tabs.Trigger>
          )
        })}
      </Tabs.List>

      {selected === null ? (
        children
      ) : (
        // `asChild`, so the page's own element is the panel and no wrapper enters the layout. `tabIndex`
        // -1 rather than Radix's 0: a panel in the Tab order would put a stop between the strip and the
        // first thing in the day, where there has never been one.
        <Tabs.Content value={selected} asChild tabIndex={-1}>
          {children}
        </Tabs.Content>
      )}
    </Tabs.Root>
  )
}
