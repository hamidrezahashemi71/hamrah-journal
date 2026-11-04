import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **A side box's fold, remembered per browser under its own key** (UI_DESIGN_SYSTEM.md §4 «SideColumn box»: "each box
 * remembers its own fold") — open unless it says `folded`. Lifted out of `LikedTips.tsx` when the mistakes box (SMB7-A,
 * D-928) needed the same two functions; a refused store still opens and folds, and is open again on the next load.
 */
export function readOpen(key: string, storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(key) !== 'folded'
  } catch {
    return true
  }
}

export function writeOpen(key: string, storage: () => WritableStorage, open: boolean): void {
  try {
    storage().setItem(key, open ? 'open' : 'folded')
  } catch {
    // The browser refused: the box still opens or folds, and is open again on the next load.
  }
}
