import { hc } from 'hono/client'

import type { TelegramSettingsInput, TelegramView } from '../../../../shared/schemas/telegram-settings.ts'
import type { TelegramAppType } from '../../../../server/http/telegram-routes.ts'
import { unwrap } from '../../../app/useResource.ts'

/**
 * Telegram's settings (5L-D part C, D-553). **The token is sent once and never read back**: every answer is the
 * server's view of it — that one is set, and its last four characters.
 */
const routes = hc<TelegramAppType>('/api/telegram')

export async function readTelegram(signal: AbortSignal): Promise<TelegramView> {
  return unwrap<TelegramView>(await routes.index.$get(undefined, { init: { signal } }))
}

export async function saveTelegram(input: TelegramSettingsInput): Promise<TelegramView> {
  return unwrap<TelegramView>(await routes.index.$put({ json: input }))
}

export async function removeTelegram(): Promise<TelegramView> {
  return unwrap<TelegramView>(await routes.index.$delete())
}

export type TestOutcome = { readonly ok: true } | { readonly ok: false; readonly error: string }

export async function testTelegram(): Promise<TestOutcome> {
  const response = await routes.test.$post()
  if (response.status === 409) return { ok: false, error: 'no-token' }
  return unwrap<TestOutcome>(response)
}
