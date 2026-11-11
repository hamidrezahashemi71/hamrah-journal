/**
 * **A market-closed day on the calendar strip** (FIELD-2 item 2, owner 2026-10-19, D-631). Pure.
 *
 * In `shared/` since WATCH-1 (D-955): the day's watch line, day.md and SIG-A's pass judge a weekend by this one rule,
 * the one the grey tab and the sessions box already use — moved from `client/features/journal/`, unchanged.
 *
 * A Saturday or a Sunday, read off the tab's own date — `YYYY-MM-DD` as a calendar date, with UTC arithmetic so no
 * zone of this machine's can move it. **One rule for "what day is this tab"**, the one news days already use (D-565):
 * the tab's date is the broker day of that name (his answer Q1). His clock and the broker's differ by 0:30–1:30, so a
 * day's weekday is the broker's for all but those minutes at its edge; a broker more than 12 h from his clock would be
 * the case to revisit. Public holidays are not in MetaTrader's exports, so they are not known here.
 */
export function isMarketClosedDay(day: string): boolean {
  const [year = 0, month = 0, date = 0] = day.split('-').map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, date)).getUTCDay()
  return weekday === 0 || weekday === 6
}
