import { isValidElement, type ReactNode } from 'react'

import { wordsFor } from '../../client/app/locale/words.ts'
import { alertText } from '../../client/features/live-guard/alertText.ts'
import { LIVE_GUARD_WORDS } from '../../client/features/live-guard/locale/index.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { AppLanguage, TelegramLanguage } from '../../shared/schemas/telegram-settings.ts'

/**
 * **An alert's line on Telegram, in the language he chose** (WRAP-2 item 1, D-564) — the sentence the day view shows,
 * from the same locale pair (`client/features/live-guard/locale`) and the same `alertText`, never a second copy of it.
 * The phone push keeps its own short English line (D-159): MetaTrader's notification cannot show Farsi reliably.
 *
 * The R-code leads, as on every transport; the figures stay Latin, as the locale writes them.
 *
 * The server imports exactly these two client modules and nothing else of the client — `server/client-imports.test.ts`
 * holds that line. Both are pure: words and `createElement`, no DOM.
 */
export function telegramLine(alert: AlertEvent, language: AppLanguage, currency: string): string {
  return `${alert.rule} ${plainText(alertText(alert, wordsFor(LIVE_GUARD_WORDS, language), currency))}`
}

/** The language a message goes out in: his choice, or — for «زبان فعلی اپ» — the one the app showed last. */
export function languageOf(chosen: TelegramLanguage, app: () => AppLanguage): AppLanguage {
  return chosen === 'app' ? app() : chosen
}

/** «تست ارسال»'s message, in that language. */
export function telegramTestLine(language: AppLanguage): string {
  return wordsFor(LIVE_GUARD_WORDS, language).telegramTest
}

/** Left-to-right isolate and its end: a Latin figure keeps its order inside a Farsi line, as `<bdi dir="ltr">` does on screen. */
export const LRI = String.fromCodePoint(0x2066)
export const PDI = String.fromCodePoint(0x2069)

/**
 * **A locale sentence as plain text.** Only what the locale files build: strings, numbers, fragments, `<bdi dir="ltr">`
 * (an isolate) and `<strong>` (its text). Deliberately small — not a renderer: anything else is read for its text.
 */
export function plainText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string') return node
  if (typeof node === 'number' || typeof node === 'bigint') return String(node)
  if (Array.isArray(node)) return node.map((child: ReactNode) => plainText(child)).join('')
  if (isValidElement<{ children?: ReactNode; dir?: string }>(node)) {
    const inner = plainText(node.props.children)
    return node.props.dir === 'ltr' ? `${LRI}${inner}${PDI}` : inner
  }
  return ''
}
