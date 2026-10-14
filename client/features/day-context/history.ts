import type { DayContextValue } from '../../../shared/schemas/day-context.ts'

/** `08:10` — a call's time on his own clock, Latin digits. */
export function clockOf(instant: string): string {
  const at = new Date(instant)
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
}

/** «نزولی 08:10 → رنج 09:43»: the day's calls in order, each with its time — the header's and the review's one line. */
export function historyLine(calls: readonly { readonly context: DayContextValue; readonly set_at: string }[], names: Readonly<Record<DayContextValue, string>>): string {
  return calls.map((call) => `${names[call.context]} ${clockOf(call.set_at)}`).join(' → ')
}
