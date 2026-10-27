/**
 * **Which of a card's actions stay on its header** (WRAP-3-LIVE item 3, owner's ruling 2026-10-27, D-762) — pure.
 *
 * The header's action slot sits in the card's fixed corner and takes no width from the kind chip: on hover it may
 * reach the chip and no further. What fits stays inline, taken in priority order — «ثبت معامله» first, then Edit and
 * Delete, then the rest in their order on the row — and a later, smaller action still takes a place a larger one left.
 * The rest goes to the card's «…» menu. Never a second line.
 */
export interface FitItem {
  /** The item's width as laid out, in CSS pixels; 0 is an action with nothing to show on this card. */
  readonly width: number
  /** 0 first. */
  readonly priority: number
}

/** One flag per item, in the items' order: true is inline. */
export function fitActions(items: readonly FitItem[], room: number, gap: number): boolean[] {
  const order = items
    .map((item, index) => ({ ...item, index }))
    .filter((item) => item.width > 0)
    .sort((a, b) => a.priority - b.priority || a.index - b.index)
  const inline = items.map(() => false)
  let used = 0
  for (const item of order) {
    const next = used === 0 ? item.width : used + gap + item.width
    if (next > room) continue
    used = next
    inline[item.index] = true
  }
  return inline
}
