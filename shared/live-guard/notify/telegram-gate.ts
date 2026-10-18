import type { TelegramPrefs, TelegramSkipReason } from '../../schemas/telegram-prefs.ts'

/**
 * **Whether one alert goes to Telegram** (FIELD-1C, owner's brief of 2026-10-18; D-586) — pure, and asked once per
 * alert, inside the tick, after the level he chose has let it through. The answer is a send or a recorded skip; the
 * alert itself is stored, shown, toasted and pushed whatever this says.
 *
 * In order:
 * 1. **His Settings** mute the rule: `muted`.
 * 2. **«ساکت کردن امروز»** on this rule and subject, for this alert's broker day: `muted-today`.
 * 3. **Level 3 always goes** — the rare, must-see alerts are never held back as a repeat.
 * 4. **The same figure again inside the window**: `repeat`. The key is the rule and the subject — the position, the group,
 *    the price alert, or the account (`''`) — of the same account; the figure is the sentence the message would carry,
 *    so it is new exactly when an amount or a price in it is. The window is measured between the two alerts' own times;
 *    at exactly N minutes the alert goes. N = 0 sends every one.
 */
export type TelegramVerdict = 'send' | TelegramSkipReason

export interface GateAlert {
  readonly rule: string
  readonly level: number
  readonly occurredUnix: number
  /** The message's own sentence for it, in one fixed language — what "the figure changed" compares. */
  readonly figure: string
}

/** The newest alert of the same account, rule and subject that went (or is going) to Telegram. */
export interface LastSent {
  readonly occurredUnix: number
  readonly figure: string
}

export function telegramGate(
  alert: GateAlert,
  prefs: Pick<TelegramPrefs, 'muted_rules' | 'repeat_minutes'>,
  mutedToday: boolean,
  last: LastSent | null,
): TelegramVerdict {
  if ((prefs.muted_rules as readonly string[]).includes(alert.rule)) return 'muted'
  if (mutedToday) return 'muted-today'
  if (alert.level === 3) return 'send'
  if (prefs.repeat_minutes === 0 || last === null) return 'send'
  const within = alert.occurredUnix - last.occurredUnix < prefs.repeat_minutes * 60
  return within && alert.figure === last.figure ? 'repeat' : 'send'
}
