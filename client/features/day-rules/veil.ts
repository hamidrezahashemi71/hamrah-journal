import type { ReadableStorage } from '../../app/language.ts'

/** What a veiled figure reads as (FIELD-1A item 4's own): the same in both languages, and no hint of its length. */
export const VEIL = '••••'

/**
 * **The test harness's pin** — `off` lifts G8's veil in this browser, as `playwright.config.ts` pins the language,
 * the theme and the mood picker: the suite's accounts are prop accounts (the account form's default), and specs
 * written before GREEN-2 read today's balance and nets. No screen of the app writes it; `day-rules.spec.ts` runs
 * without it (D-667).
 */
export const VEIL_PIN_KEY = 'hamrah.balanceVeil'

export function veilPinnedOff(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(VEIL_PIN_KEY) === 'off'
  } catch {
    return false
  }
}
