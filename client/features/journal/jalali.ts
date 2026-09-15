import { daysInMonth } from './month.ts'

/**
 * **Jalali, as a label. Never parsed back, never stored, never the structure** — PHASE3 spec §10–§11.
 *
 * `day` stays `YYYY-MM-DD` Gregorian everywhere it lives; this file only renders it a second way. Nothing may
 * call these to decide anything — a month is still a query over Gregorian `cards.day`.
 *
 * ## Why arithmetic and not `Intl`
 *
 * `Intl.DateTimeFormat('fa-IR-u-ca-persian')` would do it in one line, and `shared/no-locale-digits.test.ts`
 * bans it on purpose: its digits and its output depend on the machine (D-144, D-041's argument). So this is the
 * Borkowski algorithm as `jalaali-js` implements it — integer arithmetic over the table of years where the
 * 33-year leap cycle breaks, valid for Jalali years 1 to 3177. `jalali.test.ts` was written by hand first.
 *
 * ## The words
 *
 * Persian month names with Latin digits, so a day reads `15 Sep · 24 شهریور` and the calendars are told apart by
 * their script (D-161). Month names are not locale words — they read the same under both languages (D-162) —
 * and they are listed in `FARSI_COPY_REVIEW.md`.
 */

const MONTH_NAMES = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
] as const

/** Jalali years at which the 33-year leap pattern restarts (Borkowski). */
const BREAKS = [9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178] as const

const div = (a: number, b: number): number => Math.trunc(a / b)
const mod = (a: number, b: number): number => a - div(a, b) * b

/** The day number of a Gregorian date, counted from a fixed epoch — only ever compared with another. */
function dayNumberOf(year: number, month: number, day: number): number {
  const count =
    div((year + div(month - 8, 6) + 100100) * 1461, 4) + div(153 * mod(month + 9, 12) + 2, 5) + day - 34840408
  return count - div(div(year + 100100 + div(month - 8, 6), 100) * 3, 4) + 752
}

/**
 * For a Jalali year: the March day of its Nowruz, and how many years it is past a leap year (0 is a leap year
 * itself, so a year whose `sinceLeap` is 1 follows one).
 */
function yearFacts(jalaliYear: number): { nowruzInMarch: number; sinceLeap: number } {
  let leapsBefore = -14
  let previousBreak = -61
  let jump = 0
  for (const next of BREAKS) {
    jump = next - previousBreak
    if (jalaliYear < next) break
    leapsBefore += div(jump, 33) * 8 + div(mod(jump, 33), 4)
    previousBreak = next
  }

  let offset = jalaliYear - previousBreak
  leapsBefore += div(offset, 33) * 8 + div(mod(offset, 33) + 3, 4)
  if (mod(jump, 33) === 4 && jump - offset === 4) leapsBefore += 1

  const gregorianYear = jalaliYear + 621
  const gregorianLeaps = div(gregorianYear, 4) - div((div(gregorianYear, 100) + 1) * 3, 4) - 150
  const nowruzInMarch = 20 + leapsBefore - gregorianLeaps

  if (jump - offset < 6) offset = offset - jump + div(jump + 4, 33) * 33
  const sinceLeap = mod(mod(offset + 1, 33) - 1, 4)
  return { nowruzInMarch, sinceLeap: sinceLeap === -1 ? 4 : sinceLeap }
}

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/** `'2026-09-15'` → `{ year: 1405, month: 6, day: 24 }`. Throws on anything that is not a day. */
export function jalaliOf(day: string): { year: number; month: number; day: number } {
  const match = DAY_PATTERN.exec(day)
  if (match === null) throw new Error(`not a day: ${day}`)
  const [year, month, dayOfMonth] = [Number(match[1]), Number(match[2]), Number(match[3])]

  let jalaliYear = year - 621
  const facts = yearFacts(jalaliYear)
  let sinceNowruz = dayNumberOf(year, month, dayOfMonth) - dayNumberOf(year, 3, facts.nowruzInMarch)

  if (sinceNowruz >= 0) {
    // Farvardin to Shahrivar: six months of 31 days.
    if (sinceNowruz <= 185) return { year: jalaliYear, month: 1 + div(sinceNowruz, 31), day: mod(sinceNowruz, 31) + 1 }
    sinceNowruz -= 186
  } else {
    // Before this year's Nowruz: the tail of last year, whose Esfand has 30 days if it was a leap year.
    jalaliYear -= 1
    sinceNowruz += 179
    if (facts.sinceLeap === 1) sinceNowruz += 1
  }
  // Mehr to Esfand: months of 30 days.
  return { year: jalaliYear, month: 7 + div(sinceNowruz, 30), day: mod(sinceNowruz, 30) + 1 }
}

function monthName(month: number): string {
  const name = MONTH_NAMES[month - 1]
  if (name === undefined) throw new Error(`not a Jalali month: ${String(month)}`)
  return name
}

/** `'2026-09-15'` → `'24 شهریور'`. */
export function jalaliDayLabel(day: string): string {
  const { month, day: dayOfMonth } = jalaliOf(day)
  return `${String(dayOfMonth)} ${monthName(month)}`
}

/**
 * The Jalali months a Gregorian month covers: `'2026-09'` → `'شهریور–مهر 1405'`. Every Gregorian month crosses
 * two, because Jalali months start between the 19th and the 23rd. Across Nowruz both years are named:
 * `'اسفند 1404–فروردین 1405'`.
 */
export function jalaliMonthRange(month: string): string {
  const first = jalaliOf(`${month}-01`)
  const last = jalaliOf(`${month}-${String(daysInMonth(month)).padStart(2, '0')}`)
  if (first.year !== last.year) {
    return `${monthName(first.month)} ${String(first.year)}–${monthName(last.month)} ${String(last.year)}`
  }
  const names = first.month === last.month ? monthName(first.month) : `${monthName(first.month)}–${monthName(last.month)}`
  return `${names} ${String(first.year)}`
}
