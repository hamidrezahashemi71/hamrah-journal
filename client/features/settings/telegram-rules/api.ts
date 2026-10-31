import { hc } from 'hono/client'

import type { TelegramPrefs, TelegramPrefsInput } from '../../../../shared/schemas/telegram-prefs.ts'
import type { TelegramAppType } from '../../../../server/http/telegram-routes.ts'
import { unwrap } from '../../../app/useResource.ts'
import { announced } from '../../../app/dayChanged.ts'

/** Which rules never go to Telegram, and the dedupe window (FIELD-1C, D-584) — journal rows, so backups carry them. */
const routes = hc<TelegramAppType>('/api/telegram')

export async function readTelegramPrefs(signal: AbortSignal): Promise<TelegramPrefs> {
  return unwrap<TelegramPrefs>(await routes.prefs.$get(undefined, { init: { signal } }))
}

export async function saveTelegramPrefs(input: TelegramPrefsInput): Promise<TelegramPrefs> {
  return announced(unwrap<TelegramPrefs>(await routes.prefs.$put({ json: input })))
}
