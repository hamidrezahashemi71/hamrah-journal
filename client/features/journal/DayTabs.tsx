import * as Tabs from '@radix-ui/react-tabs'
import type { ReactElement } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import type { DayCount } from './api.ts'
import { jalaliDayLabel } from './jalali.ts'
import { isMarketClosedDay } from '../../../shared/market-closed.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import { daysOfMonth, shortDayLabel } from './month.ts'
import { opensWeek } from './strip.ts'
import type { NewsDay } from '../../../shared/news/news-days.ts'
import { useNewsMark } from '../news-day/NewsBadge.tsx'
import { useBalanceVeil } from '../day-rules/dayRules.ts'
import { useDateVeil, weekdayOf } from '../sim/dateVeil.ts'
import { SIM_WORDS } from '../sim/locale/index.ts'
import styles from './DayTabs.module.css'

/**
 * A tab for every calendar day of the month — not only the days with entries.
 *
 * The gaps are information in a journal: they are the days he did not log, and hiding them would
 * hide the thing worth noticing. So days with cards are bright, empty days are dim but still present
 * and still selectable, and today is marked. A day with a closed trade is tinted by its net — the profit
 * colour or the loss colour, faint — and its tooltip says the date and how many trades closed (D-573);
 * the card count that sat beside the number is gone (FIELD-1A item 1). A Saturday or a Sunday is a muted grey,
 * «بازار بسته» in its tooltip (FIELD-2, D-631) — unless a trade closed on it, when its net's colour wins. It is still a
 * day like any other to reach: his notes live there.
 *
 * **A cell says its weekday, not its date** (UX-14 item 1, his ruling of 2026-12-07 15:45; D-1198): one letter in Farsi,
 * two in English; the date — Gregorian and Jalali — is in its tooltip and its accessible name, which are as they were.
 * A slightly wider gap before each Monday tells one trading week from the next (`opensWeek`), nothing else added.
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

/** Tooltip lines are joined by a line break; a code point, so no tool that writes this file can mangle an escape. */
const LINE_BREAK = String.fromCharCode(10)

interface DayTabsProps {
  month: string
  /** The month's days with cards: their count, closed trades and net (D-573). */
  days: ReadonlyMap<string, DayCount>
  selected: string | null
  today: string
  /**
   * The month's counts have not arrived yet.
   *
   * Without this, a month in flight was pixel-identical to a month with nothing in it: `days` is
   * an empty Map either way, so every tab drew as a blank day and then quietly filled in. "I have
   * not logged anything this month" and "the page has not loaded" are very different statements,
   * and the tabs were making the first one on no evidence.
   */
  loading?: boolean
  onSelect: (day: string) => void
  /** The month's news days (WRAP-2 item 2f): a news day's tab carries the amber top edge, its releases in the tooltip. */
  news?: Readonly<Record<string, NewsDay>>
  /** Whose days these are — G8 (D-667): a day whose net is veiled takes no profit or loss tint, and says none. */
  accountId: string
  /**
   * What the selected day shows — one element, which becomes the tab panel the selected tab controls.
   * With no day selected there is no tab to control it, so it is rendered as it is.
   */
  children: ReactElement
}

export function DayTabs({ month, days: written, selected, today, loading = false, onSelect, news = NO_NEWS, accountId, children }: DayTabsProps) {
  // A random day in the simulator (SIM-3d, D-759): one tab, «روز بازی» and its weekday — no date, no other day to reach.
  const played = useDateVeil() !== null && selected !== null
  const sim = useWords(SIM_WORDS)
  const days = played ? [selected] : daysOfMonth(month)
  const { veiled } = useBalanceVeil(accountId)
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
        {days.map((day, index) => {
          const weekday = weekdayOf(day)
          const week = opensWeek(weekday, index)
          const entry = written.get(day)
          const count = entry?.count ?? 0
          const closed = entry?.closed_n ?? 0
          const net = veiled(day) ? null : (entry?.net_minor ?? null)
          // A tab is a sixteenth of the column: «خبر ×2» does not fit beside the date, so the tab carries the day view's
          // own mark — the amber top edge — and the badge's words in its label and tooltip (D-567).
          const mark = newsMark(news[day])
          const off = isMarketClosedDay(day)
          const veiledName = played ? `${sim.playedDay} · ${sim.weekdays[weekday]}` : null

          return (
            <Tabs.Trigger
              key={day}
              value={day}
              // "9 Sep, 1 trade" — the date as the row list writes it, and the trades that closed on it (D-573).
              // The raw ISO date read as digit soup.
              aria-label={veiledName ?? (mark === null ? words.tab(shortDayLabel(day), closed) : `${words.tab(shortDayLabel(day), closed)} · ${mark.badge}`)}
              // The date in both calendars and the trades; a news day's releases below, one per line.
              title={veiledName ?? [`${shortDayLabel(day)} (${jalaliDayLabel(day)}) · ${words.trades(closed)}`, off ? words.marketClosed : null, mark?.title].filter(Boolean).join(LINE_BREAK)}
              data-news-day={mark?.count}
              data-market-closed={off ? '' : undefined}
              data-day-net={net === null || net === 0 ? undefined : net > 0 ? 'profit' : 'loss'}
              data-opens-week={week ? '' : undefined}
              className={[
                styles.tab,
                week ? styles.opensWeek : '',
                count > 0 ? styles.written : styles.blank,
                off ? styles.off : '',
                net === null || net === 0 ? '' : net > 0 ? styles.profit : styles.loss,
                day === selected ? styles.selected : '',
                day === today ? styles.today : '',
                mark === null ? '' : styles.news,
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {veiledName === null ? <span data-weekday>{words.weekdays[weekday]}</span> : <span data-played-day>{veiledName}</span>}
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
