import { reportAppLanguage } from '../features/settings/telegram/api.ts'
import { writeLanguage, type Language } from './language.ts'

export const LANGUAGES: readonly Language[] = ['fa', 'en']

/** Whoever holds the language is handed the write and decides when it runs; `proceed` says whether it landed. */
export type LanguageHold = (proceed: () => boolean) => void

let hold: LanguageHold | null = null

/**
 * **A language waits while something must be asked first** (DS-2 item 00, D-822): a Settings category with an edit holds
 * it, so «ذخیره نشده — بروم؟» comes before the write rather than after it. One hold at a time; the release returned
 * drops only the hold it was given, so a late release cannot clear a newer one.
 */
export function holdLanguage(next: LanguageHold): () => void {
  hold = next
  return () => { if (hold === next) hold = null }
}

/**
 * **A language chosen** — from the toolbar's select or Settings → «ژورنال» (UX-6B, D-821): one function, so the two
 * never differ. Parsed, not trusted: only a language on offer, other than the one in force, is a choice. Telegram's
 * «زبان فعلی اپ» follows the switch (WRAP-2): told first, then the reload — whatever its answer. A language reloads
 * the page; the theme does not (`ThemeToggle` says why). While a hold stands, nothing is written until it says so.
 */
export function chooseLanguage(current: Language, value: string): void {
  const language = LANGUAGES.find((offered) => offered === value)
  if (language === undefined || language === current) return
  const write = (): boolean => {
    if (!writeLanguage(() => window.localStorage, language)) return false
    void reportAppLanguage(language).finally(() => { window.location.reload() })
    return true
  }
  if (hold === null) write()
  else hold(write)
}
