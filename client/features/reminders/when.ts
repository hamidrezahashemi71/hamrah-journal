import { ringsAt } from '../../../shared/reminders/schedule.ts'
import type { Reminder } from '../../../shared/schemas/reminder.ts'
import { localDay } from '../../../shared/time.ts'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { shortDayLabel } from '../journal/month.ts'

const pad = (value: number): string => String(value).padStart(2, '0')

/**
 * **When a reminder rings next, as the bell and the sidebar say it** (FIELD-1C): `14:30` today; on another day, both
 * calendars before it — `19 Oct · 27 مهر 14:30` (UX rule 6). His own clock, Latin figures.
 */
export function whenLabel(reminder: Pick<Reminder, 'status' | 'due_at' | 'snoozed_until'>, today: string): string {
  const at = new Date(ringsAt(reminder))
  const clock = `${pad(at.getHours())}:${pad(at.getMinutes())}`
  const day = localDay(at)
  return day === today ? clock : `${shortDayLabel(day)} · ${jalaliDayLabel(day)} ${clock}`
}
