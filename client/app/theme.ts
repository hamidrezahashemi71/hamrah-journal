/**
 * **The theme** — `PHASE4_SHELL_AND_POLISH_SPEC.md` §4, built to the same shape as `language.ts` and stored
 * the same way, because the spec asks for exactly that and because a second preference invented a second
 * shape would be two things to remember instead of one.
 *
 * **One more state than there are themes.** A stored theme (`shared/theme.ts`'s list — dark, light, «طلوع»), or
 * nothing stored — and nothing stored means *follow the operating system*, which is the default the spec names. `null`
 * is therefore a real value here in the same way `null` is a real Direction (D-125): it is "he has not said", not
 * "dark". The system can only ask for dark or light; «طلوع» comes only by his choice (THEME-1, D-1021).
 *
 * **Where it lives: `localStorage`**, beside the language, for D-145's reasons — a UI preference is not
 * journal data: no row, no migration, nothing in a backup. Clearing site data loses it and the app follows
 * the OS again, which costs one click to restore and touches nothing he wrote. Every access is wrapped,
 * because *touching* `window.localStorage` throws in a private window, not merely reading from it.
 *
 * **Changed live, with no reload** — and this is the one place it deliberately differs from the language.
 * The language is read once before the first render and sets `<html lang>`, `<html dir>`, Radix's provider
 * and every word together, so switching it live would need a second reader to keep four things in step
 * (D-145, D-169). The theme has exactly one reader: the `data-theme` attribute, which CSS answers on its
 * own. Nothing else can disagree with it, so there is nothing a reload would protect.
 */

import { themeOf, type Theme } from '../../shared/theme.ts'
import type { ReadableStorage, WritableStorage } from './language.ts'

export { THEMES, themeOf, type Theme } from '../../shared/theme.ts'

export const THEME_STORAGE_KEY = 'hamrah.theme'

/** With nothing stored and nothing to ask, the app is dark — he works beside dark charts (UX rule 7). */
export const DEFAULT_THEME: Theme = 'dark'

/** The stored theme, or `null` for "follow the system". A value that names no theme is treated as absent. */
export function readTheme(storage: () => ReadableStorage): Theme | null {
  try {
    return themeOf(storage().getItem(THEME_STORAGE_KEY))
  } catch {
    return null
  }
}

/**
 * Store the theme for this and every later load. **`false` when the browser refused** — a private window,
 * blocked site data, a full quota — so the caller can leave the screen as it is rather than showing a theme
 * that will be gone on the next load. It writes the one key it owns and never the language's.
 */
export function writeTheme(storage: () => WritableStorage, theme: Theme): boolean {
  try {
    storage().setItem(THEME_STORAGE_KEY, theme)
    return true
  } catch {
    return false
  }
}

/** The theme actually in force: his choice when he has made one, the system's preference when he has not. */
export function resolveTheme(stored: Theme | null, prefersLight: boolean): Theme {
  if (stored !== null) return stored
  return prefersLight ? 'light' : DEFAULT_THEME
}

/** What the OS asks for. Its own function so `resolveTheme` stays pure and testable without a DOM. */
export function prefersLight(): boolean {
  try {
    return window.matchMedia('(prefers-color-scheme: light)').matches
  } catch {
    return false
  }
}

/**
 * **The one writer of `<html data-theme>`**, used by `main.tsx` before the first render and by the theme menu
 * afterwards. One writer because two would be D-145's defect in a second costume: the attribute is the only
 * thing the palette answers to, so whatever sets it decides the theme, and a second setter is a second
 * source of truth for one value.
 */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
}
