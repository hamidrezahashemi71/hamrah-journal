import { useLayoutEffect, useMemo, type ReactNode, type Ref } from 'react'

import { signedPercent } from '../../../../shared/percent.ts'
import type { HeatDay } from '../../../../shared/schemas/day-heat.ts'
import { attributeText, ltr } from '../../../app/locale/isolate.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Tooltip } from '../../../design/index.ts'
import { jalaliDayLabel } from '../jalali.ts'
import { JOURNAL_WORDS } from '../locale/index.ts'
import { shortDayLabel } from '../month.ts'
import { HEATMAP_WORDS } from './locale/index.ts'
import { lookOf, type HeatLook } from './look.ts'
import { monthOpening, weeksOf, type HeatWindow } from './range.ts'
import styles from './Heatmap.module.css'

/** Monday first, as the grid's rows. */
const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const
/** The rows named at the grid's start: every other one, so the names have room. */
const NAMED_ROWS: ReadonlySet<number> = new Set([0, 2, 4])

type HeatWords = ReturnType<typeof useWords<typeof HEATMAP_WORDS.en>>

/** What a cell says: the date and its weekday, the trades, and the percent — or why there is none. */
export function cellLines(day: string, row: number, entry: HeatDay | undefined, words: HeatWords): ReactNode[] {
  const look = lookOf(entry)
  const lines: ReactNode[] = [`${words.weekdays[WEEKDAYS[row] ?? 'monday']} · ${shortDayLabel(day)} (${jalaliDayLabel(day)})`]
  if (entry === undefined || look === 'none') return [...lines, words.noTrade]
  lines.push(entry.trades_n === 0 ? words.noTrade : words.counts(entry.trades_n, entry.wins_n, entry.losses_n))
  lines.push(entry.pnl_bp === null ? words.noStart : ltr(signedPercent(entry.pnl_bp)))
  return lines
}

/**
 * **The map's grid** — a column a week, a row a weekday, Monday first; the columns run from the page's start edge, so in
 * Farsi the newest week is on the left. One cell is in the Tab order (`active`); the dialog moves it. `days` null while
 * the read is on its way: the cells stand in their places, dimmed, and say nothing.
 */
export function HeatGrid({ range, days, pageDay, active, onActive, onPick, ref }: {
  range: HeatWindow
  days: ReadonlyMap<string, HeatDay> | null
  pageDay: string
  active: string
  onActive: (day: string) => void
  onPick: (day: string) => void
  ref: Ref<HTMLDivElement>
}) {
  const words = useWords(HEATMAP_WORDS)
  const short = useWords(JOURNAL_WORDS).days.weekdays
  const weeks = useMemo(() => weeksOf(range), [range])
  const scroll = useScrolledTo(active, range)

  return (
    <div className={styles.scroll} ref={scroll}>
      <div className={days === null ? `${styles.grid} ${styles.loading}` : styles.grid} role="group" aria-label={words.grid} ref={ref} data-heat-grid>
        <span aria-hidden="true" className={styles.corner} />
        {WEEKDAYS.map((weekday, row) => <span key={weekday} aria-hidden="true" className={styles.weekday}>{NAMED_ROWS.has(row) ? short[weekday] : null}</span>)}
        {weeks.map((week) => {
          const opens = monthOpening(week)
          return [
            <span key={`m-${String(week[0] ?? week[6])}`} aria-hidden="true" className={styles.month}>{opens === null ? null : <bdi dir="ltr">{shortDayLabel(opens).split(' ')[1]}</bdi>}</span>,
            ...week.map((day, row) => day === null
              ? <span key={`${String(week[0] ?? week[6])}-${String(row)}`} aria-hidden="true" />
              : <Cell key={day} day={day} look={days === null ? 'none' : lookOf(days.get(day))} lines={cellLines(day, row, days?.get(day), words)} page={day === pageDay} inTabOrder={day === active} onActive={onActive} onPick={onPick} />),
          ]
        })}
      </div>
    </div>
  )
}

function Cell({ day, look, lines, page, inTabOrder, onActive, onPick }: {
  day: string
  look: HeatLook
  lines: readonly ReactNode[]
  page: boolean
  inTabOrder: boolean
  onActive: (day: string) => void
  onPick: (day: string) => void
}) {
  return (
    <Tooltip text={lines.map((line, index) => <span key={index} className={styles.tipLine}>{line}</span>)}>
      <button
        type="button"
        className={styles.cell}
        tabIndex={inTabOrder ? 0 : -1}
        aria-label={lines.map(attributeText).join(' · ')}
        aria-current={page ? 'date' : undefined}
        data-heat-day={day}
        data-look={look}
        onFocus={() => { onActive(day) }}
        onClick={() => { onPick(day) }}
      />
    </Tooltip>
  )
}

/** A narrow window shows part of the grid: the active cell's part, when the window opens and when it is another six months. */
function useScrolledTo(active: string, range: HeatWindow): (element: HTMLDivElement | null) => void {
  const ref = useMemo(() => ({ current: null as HTMLDivElement | null }), [])
  useLayoutEffect(() => {
    ref.current?.querySelector(`[data-heat-day="${active}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' })
    // Only for another window: moving between cells is the focus's own scroll.
  }, [range, ref])
  return (element) => { ref.current = element }
}
