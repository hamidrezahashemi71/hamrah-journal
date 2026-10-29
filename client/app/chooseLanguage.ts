import { reportAppLanguage } from '../features/settings/telegram/api.ts'
import { writeLanguage, type Language } from './language.ts'

export const LANGUAGES: readonly Language[] = ['fa', 'en']

/**
 * **A language chosen** — from the toolbar's select or Settings → «ژورنال» (UX-6B, D-821): one function, so the two
 * never differ. Parsed, not trusted: only a language on offer, other than the one in force, is a choice. Telegram's
 * «زبان فعلی اپ» follows the switch (WRAP-2): told first, then the reload — whatever its answer. A language reloads
 * the page; the theme does not (`ThemeToggle` says why).
 */
export function chooseLanguage(current: Language, value: string): void {
  const language = LANGUAGES.find((offered) => offered === value)
  if (language === undefined || language === current) return
  if (writeLanguage(() => window.localStorage, language)) void reportAppLanguage(language).finally(() => { window.location.reload() })
}
