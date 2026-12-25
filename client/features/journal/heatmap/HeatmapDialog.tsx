import { useDirection } from '@radix-ui/react-direction'
import { useMemo, useRef, useState, type KeyboardEvent } from 'react'

import { localDay } from '../../../../shared/time.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Arrow, Button, Dialog } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { jalaliDayLabel, jalaliOf } from '../jalali.ts'
import { monthLabel, monthOf, shiftMonth } from '../month.ts'
import { useDayHeat } from './api.ts'
import { HeatGrid } from './HeatGrid.tsx'
import { HeatLegend, HeatSummary } from './HeatSummary.tsx'
import { HEATMAP_WORDS } from './locale/index.ts'
import { arrowFrom, WINDOW_MONTHS, windowOf } from './range.ts'
import styles from './Heatmap.module.css'

/**
 * **«نقشهٔ عملکرد»** (HEATMAP-1, D-1233): the account's days over six months, weeks as columns, each cell coloured by its
 * result over that day's start balance; the window's own sums above it. Every figure is the read's (D-1232) — nothing is
 * counted here.
 *
 * **Keys**: an arrow from anywhere in the dialog goes to the grid, then moves between cells as they lie on screen; Enter
 * is a cell's own press. `Esc` closes at once: an open tooltip takes the key first (Radix), and a cell in focus always
 * has one, so the key is answered here and not left to `Dialog`, which counts a taken key as answered.
 */
export function HeatmapDialog({ accountId, day, money, onClose, onPick }: {
  accountId: string
  /** The day the page is on: marked, and the first cell the keyboard comes to. */
  day: string
  money: 'shown' | 'hidden'
  onClose: () => void
  onPick: (day: string) => void
}) {
  const words = useWords(HEATMAP_WORDS)
  const common = useWords(COMMON_WORDS)
  const dir = useDirection()
  const today = localDay() // the played day on the simulator's page
  const [endMonth, setEndMonth] = useState(() => monthOf(today))
  const range = useMemo(() => windowOf(endMonth), [endMonth])
  const [chosen, setChosen] = useState(day)
  const within = (one: string): boolean => one >= range.from && one <= range.to
  const active = within(chosen) ? chosen : within(today) ? today : range.to
  const grid = useRef<HTMLDivElement>(null)

  const read = useDayHeat(accountId, range)
  // `useResource` keeps the last answer while the next is on its way: another window's figures are never shown as this one's.
  const heat = read.data !== null && read.data.from === range.from && read.data.to === range.to ? read.data : null
  const days = useMemo(() => new Map((heat?.days ?? []).map((one) => [one.day, one])), [heat])

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClose()
      return
    }
    const next = arrowFrom(active, event.key, dir, range)
    if (next === null || event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
    const target = grid.current?.contains(document.activeElement) === true ? next : active
    setChosen(target)
    grid.current?.querySelector<HTMLElement>(`[data-heat-day="${target}"]`)?.focus()
  }

  return (
    <Dialog open size="fitted" title={words.title} onClose={onClose}>
      <div className={styles.map} onKeyDown={onKeyDown} data-heatmap={`${range.from}/${range.to}`} aria-busy={heat === null && read.error === null}>
        <div className={styles.nav}>
          <Button variant="ghost" size="sm" aria-label={words.earlier} title={words.earlier} onClick={() => { setEndMonth(shiftMonth(endMonth, -WINDOW_MONTHS)) }}>
            <Arrow towards="start" />
          </Button>
          <span className={styles.range}>
            <bdi dir="ltr">{monthLabel(monthOf(range.from))} – {monthLabel(endMonth)}</bdi>
            {' · '}
            <bdi dir="rtl" lang="fa" className={styles.quiet}>{jalaliDayLabel(range.from)} – {jalaliDayLabel(range.to)} {jalaliOf(range.to).year}</bdi>
          </span>
          <Button variant="ghost" size="sm" aria-label={words.later} title={words.later} onClick={() => { setEndMonth(shiftMonth(endMonth, WINDOW_MONTHS)) }}>
            <Arrow towards="end" />
          </Button>
        </div>
        <HeatSummary heat={heat} money={money} />
        {read.error !== null && heat === null && (
          <p className={styles.quiet} role="alert">
            {words.notRead}{' '}
            <Button variant="ghost" size="sm" onClick={read.reload}>{common.tryAgain}</Button>
          </p>
        )}
        <HeatGrid ref={grid} range={range} days={heat === null ? null : days} pageDay={day} active={active} onActive={setChosen} onPick={onPick} />
        <HeatLegend />
      </div>
    </Dialog>
  )
}
