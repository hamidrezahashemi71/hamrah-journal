import type { AppLanguage } from '../schemas/telegram-settings.ts'
import { monthHash } from '../routes-hash.ts'

/**
 * **A reminder's Telegram message** (FIELD-1C, owner's brief of 2026-10-18; D-589): the bell and its word, the note's
 * first line (≤ 120 characters, his own words, never translated), «دیرکرد» when it rang late, and the day's link — on
 * this computer's journal, so it opens on this PC only. In the language his Telegram setting chose.
 *
 * The two words live here, beside the message, not in a client locale: the server builds it and imports no client
 * module for it (scope-warden's ruling). `FARSI_COPY_REVIEW.md` §70, **APPROVED 2026-10-18**: the message says
 * «یادآوری» (his ruling); the feature itself stays «یادآور».
 */
export const REMINDER_MESSAGE_WORDS: Record<AppLanguage, { readonly reminder: string; readonly late: string }> = {
  en: { reminder: 'Reminder', late: 'late' },
  fa: { reminder: 'یادآوری', late: 'دیرکرد' },
}

export function reminderMessage(input: {
  readonly firstLine: string
  readonly late: boolean
  readonly accountId: string
  readonly day: string
  readonly origin: string
  readonly language: AppLanguage
}): string {
  const words = REMINDER_MESSAGE_WORDS[input.language]
  const late = input.late ? ` (${words.late})` : ''
  const link = `${input.origin}/${monthHash(input.accountId, input.day.slice(0, 7), input.day)}`
  return `🔔 ${words.reminder} · ${input.firstLine}${late}\n${link}`
}
