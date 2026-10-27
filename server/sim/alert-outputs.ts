import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { TelegramStore } from '../live/telegram.ts'
import { createToast, type Toast } from '../live/toast.ts'
import { TELEGRAM_OFF } from './telegram-off.ts'

/**
 * **Where a journal's alerts may go beyond its own page, decided by which journal it is** (SIM-3 item 6, D-752).
 *
 * His journal: a Windows toast and Telegram, as 5L-A-2 and 5L-D built them. The simulator's: **neither, in code** — a
 * replayed day's alert is said on its own page and nowhere else, so nothing from a practice day ever looks like his
 * market on his screen or his phone. D-736 turned Telegram off and left the toast (its scope said so); the owner's
 * SIM-3 brief turns the toast off too. One function, so the two cannot be decided in two places.
 */
export interface AlertOutputs {
  readonly toast: Toast
  /** Undefined: the guard's own, read from `secrets/`. */
  readonly telegramStore: TelegramStore | undefined
}

export const TOAST_OFF: Toast = () => undefined

export function alertOutputsFor(instance: JournalInstance): AlertOutputs {
  return instance === 'SIM' ? { toast: TOAST_OFF, telegramStore: TELEGRAM_OFF } : { toast: createToast(), telegramStore: undefined }
}
