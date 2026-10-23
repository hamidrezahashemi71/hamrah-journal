import type { TelegramStore } from '../live/telegram.ts'

/**
 * **Telegram, in the SIM journal: off, in code — not a setting** (SIM-1 brief item 4, SIM-R3, D-736).
 *
 * The one store every Telegram sender reads — the guard's alerts and the #note reminders — holds no token here, ever,
 * so nothing is sent; and saving one is refused, so a simulated alert can never reach his phone. A token in the SIM
 * data root's `secrets/` is not read: this store does not look.
 */
export class TelegramOffInSim extends Error {
  constructor() {
    super('Telegram is off in the simulator: nothing from a replayed day may reach his phone (D-736)')
  }
}

export const TELEGRAM_OFF: TelegramStore = {
  read: () => null,
  write: () => { throw new TelegramOffInSim() },
  remove: () => undefined,
}
