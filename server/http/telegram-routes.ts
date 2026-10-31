import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { z } from 'zod'

import { TelegramPrefsInputSchema } from '../../shared/schemas/telegram-prefs.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getTelegramPrefs, saveTelegramPrefs } from '../repository/telegram-prefs.ts'
import { AppLanguageSchema, TelegramSettingsInputSchema, telegramView, type TelegramSettings } from '../../shared/schemas/telegram-settings.ts'
import type { AppLanguageStore } from '../live/app-language.ts'
import type { TelegramSend, TelegramStore } from '../live/telegram.ts'
import { languageOf, telegramTestLine } from '../live/telegram-text.ts'
import { NO_STORE, revealRefused } from './reveal-guard.ts'

/**
 * **Telegram's settings and «تست ارسال»** (5L-D part C, D-553) — the Settings page's section.
 *
 * **The token goes in and comes out only on his press**: every answer is `telegramView`, which holds its last four
 * characters and nothing more — but `GET /token`, the one reveal (UX-7 item 1, D-846). An empty token in a save keeps the one stored, so the page never has to hold it to change a level.
 */
export function telegramRoutes({ db, now, store, send, appLanguage }: { db: Db; now: () => Date; store: TelegramStore; send: TelegramSend; appLanguage: AppLanguageStore }) {
  return new Hono()
    /** Which rules never go to Telegram, and the dedupe window (FIELD-1C, D-584) — in the database, so backups carry them. */
    .get('/prefs', (c) => c.json(getTelegramPrefs(db)))
    .put('/prefs', zValidator('json', TelegramPrefsInputSchema), (c) => c.json(saveTelegramPrefs(db, c.req.valid('json'), nowIsoWithOffset(now()))))
    .get('/', (c) => c.json(telegramView(store.read())))
    /** **The bot token itself, on his press** (UX-7 item 1, D-846) — never in `telegramView`, never cached (`reveal-guard.ts`). */
    .get('/token', (c) => {
      const refused = revealRefused(c)
      if (refused !== null) return refused
      const settings = store.read()
      return settings === null ? c.json({ error: 'no token is set' } as const, 404) : c.json({ token: settings.token }, 200, NO_STORE)
    })
    .put('/', zValidator('json', TelegramSettingsInputSchema), (c) => {
      const input = c.req.valid('json')
      const token = input.token === '' ? store.read()?.token : input.token
      if (token === undefined) return c.json({ refused: 'no-token' } as const, 409)
      const settings: TelegramSettings = { token, chat_id: input.chat_id, proxy_url: input.proxy_url === '' ? null : input.proxy_url, levels: input.levels, language: input.language }
      store.write(settings)
      return c.json(telegramView(settings))
    })
    .delete('/', (c) => {
      store.remove()
      return c.json(telegramView(null))
    })
    /** One message, now, with the settings stored, in the language he chose. Its answer is the redacted outcome — said on the page as it is. */
    .post('/test', async (c) => {
      const settings = store.read()
      if (settings === null) return c.json({ refused: 'no-token' } as const, 409)
      return c.json(await send(settings, telegramTestLine(languageOf(settings.language, () => appLanguage.read()))))
    })
    /** The language the app is showing (WRAP-2 item 1): told on a switch and on a save, so «زبان فعلی اپ» follows a switch. */
    .put('/app-language', zValidator('json', z.strictObject({ language: AppLanguageSchema })), (c) => {
      const { language } = c.req.valid('json')
      if (appLanguage.read() !== language) appLanguage.write(language)
      return c.json({ language })
    })
}

export const TELEGRAM_PATH = '/api/telegram'
export type TelegramAppType = ReturnType<typeof telegramRoutes>
