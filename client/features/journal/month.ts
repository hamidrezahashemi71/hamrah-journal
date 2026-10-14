/**
 * Month arithmetic, pure.
 *
 * This is out of the components on purpose: date arithmetic is where off-by-one bugs hide, and
 * the naive version of `shiftMonth` — `new Date(y, m + 1, d)` — silently lands on the wrong
 * month whenever the day of the month does not exist in the target (31 January + 1 month is
 * 3 March in a non-leap year). Pure functions here mean the hand-written test can state the
 * answer for those cases before the code exists.
 *
 * A month is 'YYYY-MM' and a day is 'YYYY-MM-DD', both LOCAL calendar values (SPEC.md §3).
 */

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

const pad = (value: number, width = 2): string => String(value).padStart(width, '0')

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

/**
 * A month has no calendar subtleties — twelve of them, always — so a shape check is the whole
 * answer here. A *day* is different, and there is no equivalent `isDay` in this file on purpose:
 * `LocalDaySchema` in shared/ is the calendar-aware check that rejects 2026-09-31, and a second
 * weaker one sitting next to it is an invitation to reach for the wrong one.
 */
export function isMonth(value: string): boolean {
  return MONTH_PATTERN.test(value)
}

/** The month a day belongs to: '2026-09-09' -> '2026-09'. */
export function monthOf(day: string): string {
  return day.slice(0, 7)
}

/** Split 'YYYY-MM' into numbers. Callers have already checked the shape. */
function parseMonth(month: string): { year: number; monthIndex: number } {
  return { year: Number(month.slice(0, 4)), monthIndex: Number(month.slice(5, 7)) - 1 }
}

/**
 * Move by whole months, never touching a day of the month.
 *
 * Working in a total count of months rather than with `Date` is what keeps 2026-01-31 + 1 from
 * becoming March: there is no day here to overflow.
 */
export function shiftMonth(month: string, delta: number): string {
  const { year, monthIndex } = parseMonth(month)
  const total = year * 12 + monthIndex + delta
  return `${pad(Math.floor(total / 12), 4)}-${pad((total % 12) + 1)}`
}

/** How many days that month really has, leap years included. */
export function daysInMonth(month: string): number {
  const { year, monthIndex } = parseMonth(month)
  // Day 0 of the next month is the last day of this one — the one `Date` trick that cannot
  // overflow, because the day is not supplied by the caller.
  return new Date(year, monthIndex + 1, 0).getDate()
}

/** Every calendar day of the month, as 'YYYY-MM-DD'. The gaps matter, so nothing is skipped. */
export function daysOfMonth(month: string): string[] {
  const count = daysInMonth(month)
  return Array.from({ length: count }, (_, index) => `${month}-${pad(index + 1)}`)
}

/** 'September 2026'. Gregorian only today; day 9 adds the Jalali line beside it. */
export function monthLabel(month: string): string {
  const { year, monthIndex } = parseMonth(month)
  return `${MONTH_NAMES[monthIndex] ?? ''} ${String(year)}`
}

/** The day-of-month number a tab shows: '2026-09-09' -> 9. */
export function dayNumber(day: string): number {
  return Number(day.slice(8, 10))
}

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * '2026-09-10' -> '10 Sep'. The short form a card row shows when its instant falls on a different
 * date from the tab it is filed under.
 *
 * It has to fit the 3.5rem time gutter, which rules out the full ISO date, and '09-10' would read
 * as a date either way round. Built from the digits and this file's own month names rather than
 * through `Intl`, for the same reason `clockTime` is: the value is already a local calendar date,
 * and pushing it through a formatter that knows about timezones is how it stops being one.
 */
export function shortDayLabel(day: string): string {
  const match = DAY_PATTERN.exec(day)
  if (match === null) return ''

  const month = MONTH_NAMES[Number(match[2]) - 1]
  if (month === undefined) return ''

  // Latin numerals and no leading zero — the journal is bilingual (UX rule 5).
  return `${String(Number(match[3]))} ${month.slice(0, 3)}`
}

/**
 * **The calendar day `delta` days from `day`** — across a month's or a year's end (WRAP-1 item 7: ← / → and a swipe
 * move one day). UTC arithmetic on the date alone, so no zone and no daylight change can move it by an hour.
 */
export function shiftDay(day: string, delta: number): string {
  const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, date + delta))
  return `${pad(shifted.getUTCFullYear(), 4)}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`
}
