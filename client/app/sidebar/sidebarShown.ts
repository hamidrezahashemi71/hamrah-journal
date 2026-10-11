import type { ReadableStorage, WritableStorage } from '../language.ts'

/**
 * **Whether the sidebar is shown** (UX-3 item 5, D-438) — the shape of `theme.ts`, stored the same way and for the same
 * reason (D-145): a UI preference is not journal data, so it has no row, no migration and is in no backup.
 * `localStorage` outlives the browser and the machine's restart, which is what "remembered" asks for.
 *
 * Two words rather than a boolean's `'true'`: what is stored says what it means when read in the browser's own tools.
 * **Anything else is "shown"** — the sidebar holds the account switcher, so the doubtful case must not hide it.
 *
 * Not D-364's ruled-out "stored fold preference": that was about remembering whether the *backup panel* was unfolded.
 */
export const SIDEBAR_STORAGE_KEY = 'hamrah.sidebar'

export function readSidebarShown(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(SIDEBAR_STORAGE_KEY) !== 'hidden'
  } catch {
    return true
  }
}

/** `false` when the browser refused the write: the sidebar still moves, and is simply back on the next load. */
export function writeSidebarShown(storage: () => WritableStorage, shown: boolean): boolean {
  try {
    storage().setItem(SIDEBAR_STORAGE_KEY, shown ? 'shown' : 'hidden')
    return true
  } catch {
    return false
  }
}
