/**
 * **Only the current broker day takes a call** (owner's ruling 2026-10-14, D-559). Pure: the route supplies the day
 * it is now on the broker's clock — or his local day, when the account's clock was never measured.
 *
 * A context is a decision made before the trades. A call made for a day already past would be set after every fill
 * of it, so it could weight nothing — and would put hindsight into the statistics v2 reads.
 */
export function maySetContext(day: string, currentDay: string): 'OK' | 'NOT_TODAY' {
  return day === currentDay ? 'OK' : 'NOT_TODAY'
}
