import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { jalaliDayLabel, jalaliMonthRange } from '../journal/jalali.ts'
import { SIM_SWITCH_WORDS } from './locale/index.ts'
import styles from './DayPicker.module.css'

/**
 * **A month of the bar file's days** (SIM-3 item 3; SIM-3d): only a day the file holds can be pressed — what the replay
 * reads is what is offered (D-754). The day picker plays the day pressed; a pack's list adds it (D-760). Opens on
 * `start`'s month, else the file's last.
 */
const monthOf = (day: string): string => day.slice(0, 7)

function shiftMonth(month: string, by: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number)
  const at = new Date(Date.UTC(year, number - 1 + by, 1))
  return `${String(at.getUTCFullYear())}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`
}

const daysIn = (month: string): number => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()

export function MonthGrid({ days, start, pressed, disabled, onPick }: {
  readonly days: readonly string[]
  readonly start: string | null
  /** Shown pressed: the day playing, or the days already in the pack. */
  readonly pressed: (day: string) => boolean
  readonly disabled: boolean
  readonly onPick: (day: string) => void
}) {
  const words = useWords(SIM_SWITCH_WORDS).day
  const last = days.at(-1)
  const [month, setMonth] = useState<string | null>(start !== null ? monthOf(start) : last === undefined ? null : monthOf(last))
  if (month === null) return null
  const inFile = new Set(days)

  return (
    <div className={styles.month} data-sim-month={month}>
      <div className={styles.row}>
        <Button size="sm" variant="ghost" aria-label={words.earlier} onClick={() => { setMonth(shiftMonth(month, -1)) }}>‹</Button>
        <span className={styles.monthName} dir="ltr">{month} · {jalaliMonthRange(month)}</span>
        <Button size="sm" variant="ghost" aria-label={words.later} onClick={() => { setMonth(shiftMonth(month, 1)) }}>›</Button>
      </div>
      <div className={styles.grid}>
        {Array.from({ length: daysIn(month) }, (_, index) => {
          const day = `${month}-${String(index + 1).padStart(2, '0')}`
          return (
            <button key={day} type="button" className={styles.day} disabled={disabled || !inFile.has(day)} aria-pressed={pressed(day)}
              title={`${day} · ${jalaliDayLabel(day)}`} data-sim-day={day} onClick={() => { onPick(day) }}>
              {String(index + 1)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
