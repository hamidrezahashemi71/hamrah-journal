import type { ReminderView } from '../../../shared/schemas/reminder.ts'

/**
 * **The sidebar's reminders: the open account's only** (§70 Q3, his ruling, 2026-10-18; D-592). The one list above
 * every page keeps every account's — a note's bell reads it — and the sidebar takes those of the account on screen.
 */
export function remindersOfAccount(list: readonly ReminderView[], accountId: string | null): readonly ReminderView[] {
  return accountId === null ? [] : list.filter((item) => item.account_id === accountId)
}
