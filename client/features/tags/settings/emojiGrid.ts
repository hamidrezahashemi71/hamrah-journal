/**
 * **The tag form's emoji box, as data and arithmetic** (UX-11 item 21, his answer 4 of 2026-11-20; D-1071): about 150
 * hand-picked emoji with their English names, in `emoji.json` beside this file — no package, no network, the system's
 * own emoji font. Searched by name and a few English words; the grid stepped by the arrows in the page's direction. Pure.
 */
export interface EmojiEntry {
  readonly emoji: string
  /** Its English name (CLDR's short name) — the button's spoken name and what a search reads first. */
  readonly name: string
  /** A few English words a search also finds it by («bull», «news», «stop»). */
  readonly keywords: readonly string[]
}

/** The list, read the first time the box opens — its own chunk, never part of the first paint. */
export async function loadEmoji(): Promise<readonly EmojiEntry[]> {
  const list = await import('./emoji.json')
  return list.default
}

/** Every entry whose name or words hold each word typed, in the list's order; nothing typed is the whole list. */
export function searchEmoji(list: readonly EmojiEntry[], query: string): readonly EmojiEntry[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter((word) => word !== '')
  if (words.length === 0) return list
  return list.filter((entry) => words.every((word) => entry.name.toLowerCase().includes(word) || entry.keywords.some((keyword) => keyword.includes(word))))
}

/**
 * Where a key moves the grid's one tab stop: forward and back along the line of text (the right arrow is back on an RTL
 * page), a row down and up by `columns`, Home and End. A row that does not exist leaves it where it is; a key that is
 * not the grid's is `null`.
 */
export function stepIn(index: number, key: string, count: number, columns: number, rtl: boolean): number | null {
  if (count === 0) return null
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const back = rtl ? 'ArrowRight' : 'ArrowLeft'
  if (key === forward) return Math.min(count - 1, index + 1)
  if (key === back) return Math.max(0, index - 1)
  if (key === 'ArrowDown') return index + columns < count ? index + columns : index
  if (key === 'ArrowUp') return index - columns >= 0 ? index - columns : index
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}
