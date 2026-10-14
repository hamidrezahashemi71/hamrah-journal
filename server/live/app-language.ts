import fs from 'node:fs'
import path from 'node:path'

import { AppLanguageSchema, type AppLanguage } from '../../shared/schemas/telegram-settings.ts'

/**
 * **The language the app is showing, as the page last reported it** (WRAP-2 item 1, D-564) — what Telegram's «زبان فعلی
 * اپ» sends in. The language itself lives in the browser (`client/app/language.ts`); the page tells it when he switches
 * it and when he saves Telegram's settings — never on a mere page view, which writes nothing.
 *
 * Kept in `<data root>/app-language.json` so a restart with no page open still knows it — a UI preference, not journal
 * data: no row, no migration, in no backup. A file missing or unreadable reads as Farsi, the app's own default.
 */
export interface AppLanguageStore {
  read(): AppLanguage
  write(language: AppLanguage): void
}

export const APP_LANGUAGE_FILE = 'app-language.json'
const DEFAULT: AppLanguage = 'fa'

export function createAppLanguageStore(dataRoot: string): AppLanguageStore {
  const file = path.join(dataRoot, APP_LANGUAGE_FILE)
  let known: AppLanguage | null = null
  return {
    read() {
      if (known !== null) return known
      try {
        const parsed = AppLanguageSchema.safeParse((JSON.parse(fs.readFileSync(file, 'utf8')) as { language?: unknown }).language)
        known = parsed.success ? parsed.data : DEFAULT
      } catch {
        known = DEFAULT
      }
      return known
    },
    write(language) {
      known = language
      fs.mkdirSync(dataRoot, { recursive: true })
      const temporary = `${file}.${String(process.pid)}.tmp`
      fs.writeFileSync(temporary, `${JSON.stringify({ language })}\n`, 'utf8')
      fs.renameSync(temporary, file)
    },
  }
}
