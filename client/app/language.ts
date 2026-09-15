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

/**
 * **A direction override that only the test harness writes** (12b, D-153).
 *
 * The e2e suite selects by English text, so once the interface is Farsi it cannot run under `fa` — yet the
 * whole suite in RTL is the net that caught 12a's LTR-assumption test. So the `e2e-rtl` Playwright project
 * seeds English plus `rtl` here, and every spec runs in both directions.
 *
 * **The app never writes this key**, and nothing a person does sets it: absent, the direction is the
 * language's. It is read wherever the direction is — one value for `<html dir>` and Radix's provider (D-145)
 * — so an override cannot mirror the CSS without the arrow keys. That it takes effect at all is asserted
 * before the RTL run starts (`e2e/rtl.setup.ts`, §7's banner).
 */
export const DIRECTION_STORAGE_KEY = 'hamrah.direction'

/** The direction to lay out in: the stored override when it is a real one, else the language's. */
export function readDirection(storage: () => ReadableStorage, language: Language): TextDirection {
  try {
    const stored = storage().getItem(DIRECTION_STORAGE_KEY)
    return stored === 'rtl' || stored === 'ltr' ? stored : directionOf(language)
  } catch {
    return directionOf(language)
  }
}
