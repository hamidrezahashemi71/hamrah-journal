import { ringsAt } from '../../../shared/reminders/schedule.ts'
import type { Reminder, ReminderInput, ReminderRepeat } from '../../../shared/schemas/reminder.ts'
import { localDay, nowIsoWithOffset } from '../../../shared/time.ts'

/**
 * **A reminder as its fields hold it** (FIELD-1C) — strings, as typed, so a form's draft can keep them (UX rule 4) —
 * and the one place they become a `ReminderInput`. Pure: "now" is an argument.
 */
export interface ReminderDraft {
  readonly on: boolean
  /** `YYYY-MM-DD`, his local day. */
  readonly date: string
  /** `HH:MM`, his local clock. */
  readonly time: string
  readonly repeat: ReminderRepeat
  readonly browser: boolean
  readonly telegram: boolean
}

const pad = (value: number): string => String(value).padStart(2, '0')
const clockOf = (date: Date): string => `${pad(date.getHours())}:${pad(date.getMinutes())}`

/** The brief's default: an hour from now, at the next whole minute; both channels on; no repeat. Off until he turns it on. */
export function freshDraft(now: Date): ReminderDraft {
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1, now.getMinutes() + (now.getSeconds() > 0 ? 1 : 0))
  return { on: false, date: localDay(at), time: clockOf(at), repeat: 'none', browser: true, telegram: true }
}

/** An open reminder as its fields: the time it rings next, on his clock. */
export function draftOf(reminder: Reminder | null, now: Date): ReminderDraft {
  if (reminder === null) return freshDraft(now)
  const at = new Date(ringsAt(reminder))
  return { on: true, date: localDay(at), time: clockOf(at), repeat: reminder.repeat, browser: reminder.channel_browser, telegram: reminder.channel_telegram }
}

export type DraftProblem = 'time' | 'past' | 'channel'

/** What the fields say, or why they cannot be saved: a time that does not read, one already gone, or no channel. */
export function inputOf(draft: ReminderDraft, now: Date): { input: ReminderInput } | { problem: DraftProblem } {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(draft.date)
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(draft.time)
  if (day === null || clock === null) return { problem: 'time' }
  const at = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), Number(clock[1]), Number(clock[2]))
  if (localDay(at) !== draft.date) return { problem: 'time' }
  if (at.getTime() <= now.getTime()) return { problem: 'past' }
  if (!draft.browser && !draft.telegram) return { problem: 'channel' }
  return { input: { due_at: nowIsoWithOffset(at), repeat: draft.repeat, channels: { browser: draft.browser, telegram: draft.telegram } } }
}

/** Two drafts that would save the same reminder — so a note's edit that left the reminder alone does not reset it. */
export const sameDraft = (left: ReminderDraft, right: ReminderDraft): boolean =>
  left.on === right.on && (!left.on || (left.date === right.date && left.time === right.time && left.repeat === right.repeat
    && left.browser === right.browser && left.telegram === right.telegram))

/** As a form's draft keeps it: strings only (`draft.ts`). */
/**
 * The fields as a form's draft keeps them. **An unticked reminder keeps no date and no time** (UX-7 item 10, D-848):
 * they are the clock's default, an hour from whenever the form opened, and mean nothing until he turns it on — kept,
 * a draft written at 12:56 would differ from a form opened at 12:57, and an emptied note would ask «بسته شود؟».
 */
export function draftValuesOf(draft: ReminderDraft): Record<string, string> {
  return {
    reminder_on: draft.on ? '1' : '', reminder_date: draft.on ? draft.date : '', reminder_time: draft.on ? draft.time : '', reminder_repeat: draft.repeat,
    reminder_browser: draft.browser ? '1' : '', reminder_telegram: draft.telegram ? '1' : '',
  }
}

const REPEATS: readonly ReminderRepeat[] = ['none', 'daily', 'weekdays']

export function draftFromValues(values: Readonly<Record<string, string | undefined>>, fallback: ReminderDraft): ReminderDraft {
  if (values.reminder_date === undefined) return fallback
  const repeat = REPEATS.find((one) => one === values.reminder_repeat) ?? 'none'
  // An unticked reminder came back with no date or time: the form's own default stands (see `draftValuesOf`).
  return {
    on: values.reminder_on === '1', date: values.reminder_date === '' ? fallback.date : values.reminder_date,
    time: values.reminder_time === undefined || values.reminder_time === '' ? fallback.time : values.reminder_time, repeat,
    browser: values.reminder_browser === '1', telegram: values.reminder_telegram === '1',
  }
}
