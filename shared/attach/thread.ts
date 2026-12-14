/**
 * **The day's cards as the feed draws them: each card, then the cards drawn under it** (LIVE-1 AMENDMENT A) — the one
 * nesting the feed, the read screen's ←/→ and `day.md` all follow, so the three cannot tell the day differently. The first two
 * hand it the day in his reading order (`feedThreads`, FEED-MOVE-1, D-1180); `day.md` in time order, always.
 *
 * Grouped under the parent, not left in place: upward-only attach (A 2) keeps the day chronological only if a child is
 * drawn right under the older card it hangs from — a parent, then its children in their own time order, each followed
 * by its own, depth-first. Read from `attached_to_card_id` alone, so a #live sits under its trade by that column, the one
 * structure (A 1), never by `live_of_card_id`.
 *
 * - `depth` is the true depth (chains are allowed, A 5b); `visualDepth` caps it at two — the indent the feed draws.
 * - `children` is how many cards are drawn directly under it — the read screen's «N کارت متصل».
 * - A card whose parent is not in the list (in the bin, filtered out, filed on another day) is a root.
 * - A loop a damaged row could make never hangs this: what no root reaches is drawn as a root, once.
 */
export const VISUAL_DEPTH_CAP = 2

export interface ThreadedCard<T> {
  readonly card: T
  readonly depth: number
  readonly visualDepth: number
  readonly children: number
}

interface Nestable {
  readonly id: string
  readonly attached_to_card_id: string | null
}

/** `cards` in the order the caller reads the day in; the answer is every card once, threaded. */
export function threadCards<T extends Nestable>(cards: readonly T[]): ThreadedCard<T>[] {
  const ids = new Set(cards.map((card) => card.id))
  const under = new Map<string, T[]>()
  for (const card of cards) {
    const parent = card.attached_to_card_id
    if (parent === null || parent === card.id || !ids.has(parent)) continue
    const siblings = under.get(parent)
    if (siblings === undefined) under.set(parent, [card])
    else siblings.push(card)
  }
  const placed = new Set<string>()
  const out: ThreadedCard<T>[] = []
  const visit = (card: T, depth: number): void => {
    if (placed.has(card.id)) return
    placed.add(card.id)
    const children = (under.get(card.id) ?? []).filter((child) => !placed.has(child.id))
    out.push({ card, depth, visualDepth: Math.min(depth, VISUAL_DEPTH_CAP), children: children.length })
    for (const child of children) visit(child, depth + 1)
  }
  for (const card of cards) {
    const parent = card.attached_to_card_id
    if (parent === null || parent === card.id || !ids.has(parent)) visit(card, 0)
  }
  for (const card of cards) visit(card, 0) // what a loop left unreached
  return out
}

/** The day's order on screen (UX-10A item 2, his brief): newest first by default, or the day as it happened. */
export type CardOrder = 'newest' | 'oldest'

/**
 * **The threads in the order he chose** (UX-10A item 2, D-1015). `oldest` is `threadCards` as it is; `newest` reverses
 * the **threads**, never the cards in them — each root keeps its cards under it, a parent first and its children in their
 * own time order, so a card drawn under another stays under it either way (his brief: "attached cards stay with their
 * parent"). Display only: day.md, the AI package, the review and the server's order stay the day as it happened.
 */
export function orderThreads<T>(threaded: readonly ThreadedCard<T>[], order: CardOrder): ThreadedCard<T>[] {
  if (order === 'oldest') return [...threaded]
  const threads: ThreadedCard<T>[][] = []
  for (const entry of threaded) {
    const last = threads[threads.length - 1]
    if (entry.depth === 0 || last === undefined) threads.push([entry])
    else last.push(entry)
  }
  return threads.reverse().flat()
}
