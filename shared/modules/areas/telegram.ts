import type { ModuleManifest } from '../manifest.ts'

/**
 * **Telegram** (§2 module: data leaves the machine) — the guard's alerts and the reminders, sent by the server through
 * his proxy when he set one. Woven: its code in settings, the guard, reminders, tips and cards is still core (D-1054).
 */
export const manifest: ModuleManifest = {
  id: 'telegram', kind: 'core', requires: ['risk', 'reminders'], entitlement: null, consent: null,
  egress: ['api.telegram.org'], secrets: ['telegram.json'],
  tables: ['telegram_prefs', 'telegram_sends', 'telegram_skips', 'telegram_mutes_today'],
  external: [],
}
