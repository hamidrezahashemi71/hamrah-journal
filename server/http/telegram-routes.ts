import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { TelegramSettingsInputSchema, telegramView, type TelegramSettings } from '../../shared/schemas/telegram-settings.ts'
import type { TelegramSend, TelegramStore } from '../live/telegram.ts'

/**
 * **Telegram's settings and «تست ارسال»** (5L-D part C, D-553) — the Settings page's section.
 *
 * **The token goes in and never comes out**: every answer is `telegramView`, which holds its last four characters and
 * nothing more. An empty token in a save keeps the one stored, so the page never has to hold it to change a level.
 */
export function telegramRoutes({ store, send }: { store: TelegramStore; send: TelegramSend }) {
  return new Hono()
    .get('/', (c) => c.json(telegramView(store.read())))
    .put('/', zValidator('json', TelegramSettingsInputSchema), (c) => {
      const input = c.req.valid('json')
      const token = input.token === '' ? store.read()?.token : input.token
      if (token === undefined) return c.json({ refused: 'no-token' } as const, 409)
      const settings: TelegramSettings = { token, chat_id: input.chat_id, proxy_url: input.proxy_url === '' ? null : input.proxy_url, levels: input.levels }
      store.write(settings)
      return c.json(telegramView(settings))
    })
    .delete('/', (c) => {
      store.remove()
      return c.json(telegramView(null))
    })
    /** One message, now, with the settings stored. Its answer is the redacted outcome — said on the page as it is. */
    .post('/test', async (c) => {
      const settings = store.read()
      if (settings === null) return c.json({ refused: 'no-token' } as const, 409)
      return c.json(await send(settings, 'Hamrah journal - test message. Alerts of the levels you chose will arrive here.'))
    })
}

export const TELEGRAM_PATH = '/api/telegram'
export type TelegramAppType = ReturnType<typeof telegramRoutes>
