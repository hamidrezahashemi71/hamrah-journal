import type { DayWatchView, WatchVerdict } from '../../../shared/watch/view.ts'

/**
 * **What the line under the day's date says — or that it says nothing** (WATCH-1, D-955; the owner's R1 and R6). Pure.
 *
 * Every rule is the server's (`shared/watch/view.ts`) — today before its first read included, since day.md must say the
 * same (D-956). Nothing for an account the pass has never watched (no view), for OPEN — a weekend, a day before the
 * first watched one, a day not over with no read — and from an older server (no field). Never a reserved place
 * (scope-warden's cut): the line is quiet, and a day's cards move by one line only on the days that have it.
 */
export interface WatchLine {
  readonly verdict: WatchVerdict
  /** `09:31–15:10` on the broker's clock — null on «نبود», which has no read to name. */
  readonly span: string | null
}

export function watchLineOf(view: DayWatchView | null | undefined): WatchLine | null {
  if (view === null || view === undefined || view.state === 'OPEN') return null
  return { verdict: view.state, span: view.from === null || view.to === null ? null : `${view.from}–${view.to}` }
}
