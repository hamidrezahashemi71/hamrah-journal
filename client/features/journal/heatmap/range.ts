import { daysInMonth, shiftDay, shiftMonth } from '../month.ts'

/**
 * **The map's window, pure** (HEATMAP-1, D-1233): six whole months ending at `endMonth`, its weeks as columns of seven
 * from Monday, and where an arrow goes. Whole months, as the strip under it draws them, so no filed day falls between
 * two windows.
 */
export const WINDOW_MONTHS = 6
const WEEK = 7

export interface HeatWindow {
  readonly from: string
  readonly to: string
}

export function windowOf(endMonth: string): HeatWindow {
  return { from: `${shiftMonth(endMonth, 1 - WINDOW_MONTHS)}-01`, to: `${endMonth}-${String(daysInMonth(endMonth)).padStart(2, '0')}` }
}

/** Monday 0 … Sunday 6. */
const rowOf = (day: string): number => (new Date(`${day}T00:00:00Z`).getUTCDay() + WEEK - 1) % WEEK

/** Every week the window touches, oldest first: seven places from Monday, null where the day is outside the window. */
export function weeksOf({ from, to }: HeatWindow): (string | null)[][] {
  const weeks: (string | null)[][] = []
  for (let monday = shiftDay(from, -rowOf(from)); monday <= to; monday = shiftDay(monday, WEEK)) {
    weeks.push(Array.from({ length: WEEK }, (_, row) => {
      const day = shiftDay(monday, row)
      return day < from || day > to ? null : day
    }))
  }
  return weeks
}

/** The month a week's column is named for: the one whose first day is in it. */
export const monthOpening = (week: readonly (string | null)[]): string | null => week.find((day) => day?.endsWith('-01') === true) ?? null

/**
 * Where an arrow goes from `day`, as the grid lies on screen: up and down a day, left and right a week — right is later
 * in a left-to-right page and earlier in a right-to-left one. The same day at the window's edge; null for another key.
 */
export function arrowFrom(day: string, key: string, dir: 'ltr' | 'rtl', { from, to }: HeatWindow): string | null {
  const later = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
  const steps: Readonly<Record<string, number>> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: later === 'ArrowLeft' ? WEEK : -WEEK, ArrowRight: later === 'ArrowRight' ? WEEK : -WEEK }
  const step = steps[key]
  if (step === undefined) return null
  const next = shiftDay(day, step)
  return next < from || next > to ? day : next
}
