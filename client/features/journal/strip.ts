/**
 * **The month strip's rows**, pure (`DayTabs`). Two even rows of sixteen (13a, D-178): the columns are
 * `DayTabs.module.css`'s `repeat(16, …)`, and this number must say the same — change both or neither.
 */
export const STRIP_COLUMNS = 16

/**
 * **A Monday opens a trading week** (UX-14 item 1, his ruling of 2026-12-07 15:45, Q1 = A): since the cells say the
 * weekday, "Mo" comes four or five times a month, and a slightly wider gap before each Monday tells one week from the
 * next — nothing else added. Not where the Monday begins a row of the strip: nothing stands before it there, and a gap
 * would only push that row's first cell out of line with the row above.
 *
 * `weekday` is `weekdayOf`'s word for the cell's date (`getUTCDay()`'s order), `index` its place in the month.
 */
export function opensWeek(weekday: string, index: number): boolean {
  return weekday === 'monday' && index % STRIP_COLUMNS !== 0
}
