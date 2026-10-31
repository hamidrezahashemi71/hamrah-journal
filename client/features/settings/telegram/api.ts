import { hc } from 'hono/client'

import type { AppLanguage, TelegramSettingsInput, TelegramView } from '../../../../shared/schemas/telegram-settings.ts'
import type { TelegramAppType } from '../../../../server/http/telegram-routes.ts'
import { REVEAL_HEADER } from '../../../../shared/secret-reveal.ts'
import { unwrap } from '../../../app/useResource.ts'
import { announced } from '../../../app/dayChanged.ts'

/**
 * Telegram's settings (5L-D part C, D-553). **The token is sent once, and read back only on his press**: every answer
 * is the server's view of it — that one is set, and its last four characters — but `revealTelegramToken` (D-846).
 */
const routes = hc<TelegramAppType>('/api/telegram')

export async function readTelegram(signal: AbortSignal): Promise<TelegramView> {
  return unwrap<TelegramView>(await routes.index.$get(undefined, { init: { signal } }))
}

/** The bot token itself, on his press of the eye or the copy icon (UX-7 item 1, D-846) — held by the page only while shown. */
export async function revealTelegramToken(): Promise<string> {
  return (await unwrap<{ token: string }>(await routes.token.$get(undefined, { headers: { [REVEAL_HEADER]: '1' } }))).token
}

export async function saveTelegram(input: TelegramSettingsInput): Promise<TelegramView> {
  return announced(unwrap<TelegramView>(await routes.index.$put({ json: input })))
}

export async function removeTelegram(): Promise<TelegramView> {
  return announced(unwrap<TelegramView>(await routes.index.$delete()))
}

export type TestOutcome = { readonly ok: true } | { readonly ok: false; readonly error: string }

export async function testTelegram(): Promise<TestOutcome> {
  const response = await routes.test.$post()
  if (response.status === 409) return { ok: false, error: 'no-token' }
  return unwrap<TestOutcome>(response)
}

/**
 * **The app's language, told to the server** (WRAP-2 item 1, D-564) — for Telegram's «زبان فعلی اپ». Told when he
 * acts, never when a page is only viewed (a view writes nothing — `terminal.spec.ts` holds that): when he switches the
 * language, and when he saves Telegram's settings. Never rejects: a failure is not his to see, and Telegram keeps the
 * language it was last told.
 */
export async function reportAppLanguage(language: AppLanguage): Promise<void> {
  await routes['app-language'].$put({ json: { language } }).catch(() => undefined)
}
