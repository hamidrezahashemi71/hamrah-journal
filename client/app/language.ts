/**
 * The interface language, and the text direction that follows from it — `PHASE3_LOCALIZATION_AND_UI_SPEC.md`
 * §5 and §7.
 *
 * **One value decides both `<html dir>` and Radix's `DirectionProvider`.** They must never disagree: CSS
 * mirrors from the attribute, while Radix decides which arrow key means "next" from its own context, and
 * a Radix context left at its `ltr` default would flip nothing and say nothing about it.
 *
 * **Where it lives: `localStorage`.** A UI preference is not journal data — it has no row, no migration and
 * no place in a backup. The trade-off, named: clearing the browser's site data loses the setting, and it
 * comes back as Farsi, which costs one change to restore. Nothing he wrote is touched.
 *
 * **Farsi by default**, because that is the owner's language and the reason phase 3 exists. Nothing is
 * translated yet (12b), so today the default mirrors the layout with English text in it.
 */

export type Language = 'fa' | 'en'

/** Named for text, because `Direction` in this codebase is LONG or SHORT. */
export type TextDirection = 'rtl' | 'ltr'

export const LANGUAGE_STORAGE_KEY = 'hamrah.language'

export const DEFAULT_LANGUAGE: Language = 'fa'

/** Just enough of `Storage` to read one key. Structural, so the test needs no DOM. */
export interface ReadableStorage {
  getItem: (key: string) => string | null
}

/**
 * The stored language, or the default.
 *
 * Takes a getter rather than the storage itself: **touching `window.localStorage` can throw** — a private
 * window, blocked site data — and that throw has to land inside the `try` like `getItem`'s does, or the
 * app fails to start over a preference. The same reason `useCardDraft.ts` wraps every access.
 */
export function readLanguage(storage: () => ReadableStorage): Language {
  try {
    const stored = storage().getItem(LANGUAGE_STORAGE_KEY)
    return stored === 'fa' || stored === 'en' ? stored : DEFAULT_LANGUAGE
  } catch {
    return DEFAULT_LANGUAGE
  }
}

export function directionOf(language: Language): TextDirection {
  return language === 'fa' ? 'rtl' : 'ltr'
}
