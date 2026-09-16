/**
 * **How a day opens: folded or not** (14c §5) — built to `app/theme.ts`'s shape exactly, and stored the same way,
 * because a third preference with a third shape is one more thing to remember.
 *
 * **One key, not one per card.** Which cards are folded right now is React state in the day view and dies with it
 * (`folds.ts`). Keying that by card id in `localStorage` would be the kind-looking mistake: a year of journalling is
 * thousands of keys that never expire, to remember something he does not want remembered — that card #47 was
 * folded last March. What "remember it for next time" means is how the day opens (D-209).
 *
 * **`localStorage`, for D-145's reasons**: a UI preference is not journal data — no row, no migration, nothing in
 * a backup. Every access is wrapped, because touching `window.localStorage` throws in a private window.
 */

import type { ReadableStorage, WritableStorage } from '../../../app/language.ts'

export const START_FOLDED_STORAGE_KEY = 'hamrah.cards.collapsed'

/** Unfolded unless he has said otherwise — and the whole e2e suite reads cards because they are on screen (14c §2). */
export const DEFAULT_START_FOLDED = false

/** What he stored, or `null` when nothing readable is stored. Only `'true'` and `'false'` are values. */
export function readStartFolded(storage: () => ReadableStorage): boolean | null {
  try {
    const stored = storage().getItem(START_FOLDED_STORAGE_KEY)
    return stored === 'true' ? true : stored === 'false' ? false : null
  } catch {
    return null
  }
}

/**
 * Store it for the next load. **`false` when the browser refused**, so the control can stay as it was rather than
 * showing a choice that will be gone on reload. It writes the one key it owns.
 */
export function writeStartFolded(storage: () => WritableStorage, startFolded: boolean): boolean {
  try {
    storage().setItem(START_FOLDED_STORAGE_KEY, String(startFolded))
    return true
  } catch {
    return false
  }
}

/** How the day opens: his choice when he made one, unfolded when he has not. */
export function resolveStartFolded(stored: boolean | null): boolean {
  return stored ?? DEFAULT_START_FOLDED
}
