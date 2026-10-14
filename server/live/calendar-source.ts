import { calendarFileOf, parseCalendar, type CalendarReading } from '../../shared/news/calendar.ts'
import type { NotifyFiles } from './notify-files.ts'

/**
 * **The recorder's calendar file, read for a login** (5L-D, D-549; shared since WRAP-2, D-565) — the one reader the news
 * alerts, the news-day marks and the day review all use, so they can never read two different files.
 *
 * - **The file is the EA's** (`calendar-<login>.csv` in `Common\Files\HamrahJournal\`, rewritten every hour). It is read
 *   through `notify-files.ts`, the one module that touches that folder for reading; nothing here writes there.
 * - **A file caught mid-rewrite is not a calendar**: the last whole one read for that login stands until the next is.
 * - A file that cannot be read, or has lines of another shape, is reported once, never thrown.
 */
export type WholeCalendar = Omit<Extract<CalendarReading, { state: 'whole' }>, 'state' | 'skipped'>

export interface CalendarSource {
  /** The last whole calendar for the login, or null when there has never been one. */
  of(login: number): WholeCalendar | null
}

export function createCalendarSource(deps: { readonly files: Pick<NotifyFiles, 'read'>; readonly report?: (cause: unknown) => void }): CalendarSource {
  const lastWhole = new Map<number, WholeCalendar>()
  let reportedFor: string | null = null
  const reportOnce = (key: string, cause: unknown): void => {
    if (reportedFor === key) return
    reportedFor = key
    ;(deps.report ?? console.error)(cause)
  }

  return {
    of(login) {
      let text: string | null
      try {
        text = deps.files.read(calendarFileOf(login))
      } catch (cause: unknown) {
        reportOnce(`unreadable:${String(login)}`, cause)
        return lastWhole.get(login) ?? null
      }
      if (text === null) return null
      const reading = parseCalendar(text)
      if (reading.state === 'whole') {
        if (reading.skipped > 0) reportOnce(`skipped:${String(login)}:${String(reading.written_unix)}`, new Error(`[news] ${calendarFileOf(login)}: ${String(reading.skipped)} lines of another shape were skipped`))
        lastWhole.set(login, { written_unix: reading.written_unix, from_unix: reading.from_unix, to_unix: reading.to_unix, events: reading.events })
      }
      return lastWhole.get(login) ?? null
    },
  }
}
