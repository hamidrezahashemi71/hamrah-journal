import { reminderMessage } from '../../shared/reminders/message.ts'
import { isDue, ring } from '../../shared/reminders/schedule.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import type { AppLanguageStore } from '../live/app-language.ts'
import type { TelegramSend, TelegramStore } from '../live/telegram.ts'
import { languageOf } from '../live/telegram-text.ts'
import {
  countReminderTry,
  listDueReminderSends,
  listWaitingReminders,
  markReminderSent,
  markReminderUnsent,
  subjectOfRing,
  writeReminder,
} from '../repository/reminders.ts'

/**
 * **The reminders' pass** (FIELD-1C, owner's brief of 2026-10-18; D-587, D-588) — run by the server's one loop on every
 * tick, before the guard's and whether or not a guard runs: a Telegram reminder rings whenever the journal service runs.
 * It has no timer of its own (D-386's one loop; `timer-confinement.test.ts`).
 *
 * 1. **What is due rings** — `schedule.ts` says what ringing does — and only a reminder of a live note: one in the bin
 *    waits, and rings late once it is restored. A reminder missed while the service was down rings once, on the first
 *    tick after the start, marked late («دیرکرد»). A waiting-list task's reminder (WAIT-1, D-787) rings the same way; its
 *    message names the task and links to no day.
 * 2. **Its Telegram message goes out**, counted before it goes, never awaited, one retry ten seconds on; a second
 *    failure — or no Telegram set up — is «ارسال نشد» on the reminder. Never silent, and the log line names the reminder
 *    and the redacted reason only: no token, no chat, no text.
 *
 * The browser's notification is the page's own (`client/features/reminders/`): nothing here knows of it.
 */
export interface ReminderPass {
  tick(now: Date): void
}

export const REMINDER_RETRY_SECONDS = 10

export function createReminderPass(deps: {
  readonly db: Db
  readonly store: Pick<TelegramStore, 'read'>
  readonly send: TelegramSend
  readonly appLanguage: Pick<AppLanguageStore, 'read'>
  /** Where this journal is opened — `http://127.0.0.1:8787` — for the day's link. */
  readonly origin: string
  /** When an answer came back. */
  readonly now: () => Date
  readonly report?: (cause: unknown) => void
}): ReminderPass {
  const report = deps.report ?? console.error
  /** Tries still waiting for their answer, so a tick that comes before it does not send them again. */
  const inFlight = new Set<string>()

  function ringDue(now: Date, telegramConfigured: boolean): void {
    for (const reminder of listWaitingReminders(deps.db)) {
      if (isDue(reminder, now)) writeReminder(deps.db, ring(reminder, now, telegramConfigured), reminder.status)
    }
  }

  function sendDue(now: Date): void {
    const at = nowIsoWithOffset(now)
    const settings = deps.store.read()
    for (const reminder of listDueReminderSends(deps.db, Math.floor(now.getTime() / 1000))) {
      if (inFlight.has(reminder.id)) continue
      const note = subjectOfRing(deps.db, reminder)
      // Telegram turned off since it rang, or its second try never answered: said, not dropped.
      if (settings === null || reminder.telegram_attempts >= 2 || note === null) {
        markReminderUnsent(deps.db, reminder.id, at)
        continue
      }
      const attempt = reminder.telegram_attempts + 1
      if (!countReminderTry(deps.db, reminder.id, attempt, nowIsoWithOffset(new Date(now.getTime() + REMINDER_RETRY_SECONDS * 1000)), at)) continue
      const text = reminderMessage({
        firstLine: note.first_line, late: reminder.late, accountId: note.account_id, day: note.day, origin: deps.origin,
        language: languageOf(settings.language, () => deps.appLanguage.read()),
      })
      inFlight.add(reminder.id)
      void deps.send(settings, text).then((outcome) => {
        const when = nowIsoWithOffset(deps.now())
        if (outcome.ok) markReminderSent(deps.db, reminder.id, when)
        else {
          if (attempt >= 2) markReminderUnsent(deps.db, reminder.id, when)
          report(new Error(`[reminder] ${reminder.id} not sent (try ${String(attempt)} of 2): ${outcome.error}`))
        }
      }).catch(report).finally(() => {
        inFlight.delete(reminder.id)
      })
    }
  }

  return {
    tick(now) {
      ringDue(now, deps.store.read() !== null)
      sendDue(now)
    },
  }
}
