import { z } from 'zod'

import { AlertLevelSchema } from './alert-event.ts'

/**
 * **Telegram, the third alert transport** (5L-D part C, owner's brief 2026-10-14, D-553).
 *
 * The bot token and the chat id are his; the token is a secret. **It is stored in `data/secrets/telegram.json` and
 * nowhere else** — not the database, so no backup, restore or export can carry it — and it never comes back out of
 * the server: the page is told only that one is set, and its last four characters.
 */

/** BotFather's shape: the bot's number, a colon, and the secret part. */
export const TelegramTokenSchema = z.string().regex(/^[0-9]{5,15}:[A-Za-z0-9_-]{30,64}$/, 'a bot token looks like 123456789:AAH…, as BotFather gave it')

/** A user or group id (a group's is negative), or a public channel's `@name`. */
export const TelegramChatIdSchema = z.string().regex(/^(-?[0-9]{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/, 'a chat id is a number like 123456789, or @channel')

/** An HTTP proxy, `http://127.0.0.1:10809` — the plan dialog's ruling (D-554): HTTP only, no SOCKS. */
export const TelegramProxySchema = z
  .string()
  .max(200)
  .refine((value) => {
    try {
      const url = new URL(value)
      // No name or password in it: the proxy's address is shown back on the page, so it may hold no secret.
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname !== '' && url.username === '' && url.password === ''
        && (url.pathname === '/' || url.pathname === '') && url.search === '' && url.hash === ''
    } catch {
      return false
    }
  }, 'a proxy is an address like http://127.0.0.1:10809, with no name or password in it')

const LevelsSchema = z.array(AlertLevelSchema).max(3).refine((levels) => new Set(levels).size === levels.length, 'each level once')

/** The interface's two languages, as the page reports which one it is showing (WRAP-2 item 1). */
export const AppLanguageSchema = z.enum(['fa', 'en'])

/**
 * **«زبان پیام‌ها»** (WRAP-2 item 1, owner 2026-10-14, D-564): Farsi, English, or `app` — whichever language the app is
 * showing when the alert is sent. `app` is his default, and what a file written before WRAP-2 reads as.
 */
export const TelegramLanguageSchema = z.enum(['fa', 'en', 'app'])
export const DEFAULT_TELEGRAM_LANGUAGE = 'app' as const

/** What the secrets file holds. */
export const TelegramSettingsSchema = z.strictObject({
  token: TelegramTokenSchema,
  chat_id: TelegramChatIdSchema,
  proxy_url: TelegramProxySchema.nullable(),
  /** Which alert levels go to Telegram. His default: 2 and 3. */
  levels: LevelsSchema,
  language: TelegramLanguageSchema.default(DEFAULT_TELEGRAM_LANGUAGE),
})

/** What the page sends. An empty token keeps the one stored; a first save must give one. */
export const TelegramSettingsInputSchema = z.strictObject({
  token: z.union([z.literal(''), TelegramTokenSchema]),
  chat_id: TelegramChatIdSchema,
  proxy_url: z.union([z.literal(''), TelegramProxySchema]),
  levels: LevelsSchema,
  language: TelegramLanguageSchema,
})

/** What the page is told. Never the token. */
export const TelegramViewSchema = z.discriminatedUnion('configured', [
  z.strictObject({ configured: z.literal(false), levels: LevelsSchema, language: TelegramLanguageSchema }),
  z.strictObject({
    configured: z.literal(true),
    token_last4: z.string().length(4),
    chat_id: TelegramChatIdSchema,
    proxy_url: TelegramProxySchema.nullable(),
    levels: LevelsSchema,
    language: TelegramLanguageSchema,
  }),
])

export const DEFAULT_TELEGRAM_LEVELS = [2, 3] as const

export type AppLanguage = z.infer<typeof AppLanguageSchema>
export type TelegramLanguage = z.infer<typeof TelegramLanguageSchema>
export type TelegramSettings = z.infer<typeof TelegramSettingsSchema>
export type TelegramSettingsInput = z.infer<typeof TelegramSettingsInputSchema>
export type TelegramView = z.infer<typeof TelegramViewSchema>

export function telegramView(settings: TelegramSettings | null): TelegramView {
  if (settings === null) return { configured: false, levels: [...DEFAULT_TELEGRAM_LEVELS], language: DEFAULT_TELEGRAM_LANGUAGE }
  return { configured: true, token_last4: settings.token.slice(-4), chat_id: settings.chat_id, proxy_url: settings.proxy_url, levels: settings.levels, language: settings.language }
}
