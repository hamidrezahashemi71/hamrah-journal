import { SNOOZE_MINUTES, type Reminder, type ReminderRepeat } from '../schemas/reminder.ts'
import { nowIsoWithOffset } from '../time.ts'

/**
 * **When a reminder rings, and what ringing does to it** (FIELD-1C, owner's brief of 2026-10-18; D-587) — pure: every
 * function takes "now" as an argument, and the server's pass and the page's one timer ask the same questions here.
 *
 * - **Due**: a pending one at its `due_at`, a snoozed one at its `snoozed_until`. A fired one waits for him.
 * - **Late** («دیرکرد»): it rings more than two minutes after its time — the service was down, or the note was in the
 *   bin. A reminder missed several times rings **once**, and a repeating one moves on to its first time after now.
 * - **Repeat**: `daily`, or `weekdays` — Monday to Friday by his own clock (plan dialog Q3) — keeping the wall-clock
 *   time he chose, so 09:00 stays 09:00.
 */

/** Past this, a ring is «دیرکرد»: the minute the pass may take, and a minute more. */
export const LATE_AFTER_SECONDS = 120
/** The note's first line, as the message, the sidebar and the bell say it (the brief: ≤ 120 characters). */
export const FIRST_LINE_MAX = 120

const unix = (instant: string): number => Math.floor(Date.parse(instant) / 1000)

/** The same wall-clock time, one local day on. */
function nextLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, date.getHours(), date.getMinutes(), date.getSeconds())
}

/** Saturday or Sunday on his clock. */
const isWeekend = (date: Date): boolean => date.getDay() === 0 || date.getDay() === 6

/** The first time of this repeat strictly after `after`, stepping from `from` — `from` itself when it already is. */
export function nextOccurrence(from: Date, repeat: Exclude<ReminderRepeat, 'none'>, after: Date): Date {
  let next = from
  while (next.getTime() <= after.getTime() || (repeat === 'weekdays' && isWeekend(next))) next = nextLocalDay(next)
  return next
}

/** The instant it rings next: the snooze's while snoozed, its own time otherwise. */
export const ringsAt = (reminder: Pick<Reminder, 'status' | 'due_at' | 'snoozed_until'>): string =>
  reminder.status === 'snoozed' && reminder.snoozed_until !== null ? reminder.snoozed_until : reminder.due_at

export function isDue(reminder: Pick<Reminder, 'status' | 'due_at' | 'snoozed_until'>, now: Date): boolean {
  return (reminder.status === 'pending' || reminder.status === 'snoozed') && unix(ringsAt(reminder)) <= Math.floor(now.getTime() / 1000)
}

/**
 * **It rings.** Fired — or, repeating, pending again at its next time — with the ring's time and whether it is late.
 * Telegram's send for this ring starts afresh: due now when Telegram is set up, failed at once when it is not — never
 * silently dropped (the brief).
 */
export function ring(reminder: Reminder, now: Date, telegramConfigured: boolean): Reminder {
  const at = nowIsoWithOffset(now)
  const late = Math.floor(now.getTime() / 1000) - unix(ringsAt(reminder)) > LATE_AFTER_SECONDS
  const due_at = reminder.repeat === 'none' ? reminder.due_at : nowIsoWithOffset(nextOccurrence(new Date(reminder.due_at), reminder.repeat, now))
  const telegram = !reminder.channel_telegram
    ? { telegram_state: null, telegram_attempts: 0, telegram_next_at: null }
    : telegramConfigured
      ? { telegram_state: 'pending' as const, telegram_attempts: 0, telegram_next_at: at }
      : { telegram_state: 'failed' as const, telegram_attempts: 0, telegram_next_at: null }
  return {
    ...reminder, ...telegram, due_at, late,
    status: reminder.repeat === 'none' ? 'fired' : 'pending', snoozed_until: null, fired_at: at, updated_at: at,
  }
}

/**
 * **Whether «10 دقیقه بعد» means anything for it: only a ring can be snoozed** (`data-integrity-reviewer`, FIELD-1C) —
 * a fired one, one already snoozed, or a repeating one that has rung and waits for its next time. A one-off not yet
 * rung cannot be: snoozed, it would ring in ten minutes and its own time would never come.
 */
export function canSnooze(reminder: Pick<Reminder, 'status' | 'repeat' | 'fired_at'>): boolean {
  return reminder.status === 'fired' || reminder.status === 'snoozed' || (reminder.status === 'pending' && reminder.repeat !== 'none' && reminder.fired_at !== null)
}

/** «۱۰ دقیقه بعد»: it rings again in ten minutes; a repeating one keeps its own next time as well. */
export function snooze(reminder: Reminder, now: Date): Reminder {
  const at = nowIsoWithOffset(now)
  return { ...reminder, status: 'snoozed', snoozed_until: nowIsoWithOffset(new Date(now.getTime() + SNOOZE_MINUTES * 60_000)), updated_at: at }
}

/** «دیده شد» (`done`, the word since UX-11 item 27): kept, hidden, never rings again. */
export function done(reminder: Reminder, now: Date): Reminder {
  return { ...reminder, status: 'done', snoozed_until: null, updated_at: nowIsoWithOffset(now) }
}

/** The note's first line with words in it, trimmed, cut to the brief's 120 characters with «…». */
export function firstLine(body: string): string {
  const line = body.split(/\r?\n/).map((part) => part.trim()).find((part) => part !== '') ?? ''
  return line.length <= FIRST_LINE_MAX ? line : `${line.slice(0, FIRST_LINE_MAX - 1)}…`
}
