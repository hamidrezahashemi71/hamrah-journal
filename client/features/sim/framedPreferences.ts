import { writeLanguage, type Language, type WritableStorage } from '../../app/language.ts'
import { themeOf, writeTheme } from '../../app/theme.ts'

/**
 * **His language and theme, carried into the framed simulator** (SIM-3, D-750). The simulator's page is another origin
 * (its own port), so it has its own storage and would open in the defaults; his journal's window names both on the
 * frame's address, and the simulator's page writes them before its first render. Only these two values, only on the
 * simulator's page, and anything else on the address is ignored.
 */
const LANGUAGES: readonly Language[] = ['fa', 'en']

export function carryFramedPreferences(search: string, storage: () => WritableStorage): void {
  const asked = new URLSearchParams(search)
  const language = LANGUAGES.find((one) => one === asked.get('lang'))
  const theme = themeOf(asked.get('theme'))
  if (language !== undefined) writeLanguage(storage, language)
  if (theme !== null) writeTheme(storage, theme)
}
