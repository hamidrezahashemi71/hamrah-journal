import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **Whether the sessions box is open or folded to its rail** (FIELD-3, D-636) — per browser, as the feed's own
 * (`position-feed/feedOpen.ts`, D-625) under a key of its own. **Anything else is "open"**.
 */
export const SESSIONS_STORAGE_KEY = 'hamrah.sessionsBox'

export function readSessionsOpen(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(SESSIONS_STORAGE_KEY) !== 'folded'
  } catch {
    return true
  }
}

/** `false` when the browser refused the write: the box still folds, and is open again on the next load. */
export function writeSessionsOpen(storage: () => WritableStorage, open: boolean): boolean {
  try {
    storage().setItem(SESSIONS_STORAGE_KEY, open ? 'open' : 'folded')
    return true
  } catch {
    return false
  }
}
