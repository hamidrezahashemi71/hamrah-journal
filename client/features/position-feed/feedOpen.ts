import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **Whether the position feed is open or folded to its rail** (FIELD-1G, D-625) — per browser, `sidebarShown.ts`'s
 * shape and D-145's reason: a view preference is not journal data. **Anything else is "open"**, the brief's default.
 */
export const FEED_STORAGE_KEY = 'hamrah.positionFeed'

export function readFeedOpen(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(FEED_STORAGE_KEY) !== 'folded'
  } catch {
    return true
  }
}

/** `false` when the browser refused the write: the feed still folds, and is open again on the next load. */
export function writeFeedOpen(storage: () => WritableStorage, open: boolean): boolean {
  try {
    storage().setItem(FEED_STORAGE_KEY, open ? 'open' : 'folded')
    return true
  } catch {
    return false
  }
}
