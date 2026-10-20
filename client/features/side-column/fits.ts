/**
 * **Whether the feed has room beside the column** (FIELD-1G, D-625). Measured, not a breakpoint: the room is what the
 * window leaves past the column's inline-end edge — the column is centred beside a rail that is 10rem or nothing, so
 * the same window has more room with the rail put away (1320 px with it, 1160 px without, at `--column-max` 600 px and
 * `--feed-room` 280 px). The need is `--feed-room`, read from the tokens, never a number written here.
 */
export function feedFits(roomPx: number | null, needPx: number | null): boolean {
  return roomPx !== null && needPx !== null && roomPx >= needPx
}

/** The room past the column's inline-end edge: its left in a right-to-left page, the window's width less its right otherwise. */
export function roomBeside(column: { readonly left: number; readonly right: number }, windowWidth: number, direction: 'rtl' | 'ltr'): number {
  return Math.floor(direction === 'rtl' ? column.left : windowWidth - column.right)
}

/** A length token in px — `280px` — or null when the page holds no such token. */
export function pxOf(token: string): number | null {
  const match = /^(\d+)px$/.exec(token.trim())
  return match === null ? null : Number(match[1])
}
