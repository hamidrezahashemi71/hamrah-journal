import type { ReminderInput, ReminderView } from '../../../shared/schemas/reminder.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

/**
 * His reminders (FIELD-1C, D-587) — a journal read and write. Every answer is the whole open list, so the sidebar, a
 * note's bell and the page's one timer are re-drawn from what the server holds, never from a guess.
 */
type List = { reminders: ReminderView[] }
const routes = api.api.reminders

export async function readReminders(signal: AbortSignal): Promise<ReminderView[]> {
  return (await unwrap<List>(await routes.$get(undefined, { init: { signal } }))).reminders
}

export async function setReminder(cardId: string, input: ReminderInput): Promise<ReminderView[]> {
  return (await announced(unwrap<List>(await routes.card[':cardId'].$put({ param: { cardId }, json: input })))).reminders
}

export async function snoozeReminder(id: string): Promise<ReminderView[]> {
  return (await announced(unwrap<List>(await routes[':id'].snooze.$post({ param: { id } })))).reminders
}

export async function doneReminder(id: string): Promise<ReminderView[]> {
  return (await announced(unwrap<List>(await routes[':id'].done.$post({ param: { id } })))).reminders
}
