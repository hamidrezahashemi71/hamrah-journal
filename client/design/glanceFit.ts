/**
 * **Whether a folded card's glance fits its header's row** (UX-12 item 10, D-1109) — pure; `useGlanceFit` measures.
 *
 * The header is `[lead] [glance] [amount] [trailing]`, its parts a gap apart. The glance stands on the row only while the
 * lead's WHOLE natural width — never the one it was cut to — the glance, and what holds the corner all fit: nothing on
 * the row is truncated for it. Otherwise it drops to a line of its own under the summary. Nothing here depends on where
 * the glance is now, so the answer cannot flicker.
 */
export interface GlanceRoom {
  /** The header's own width. */
  readonly header: number
  /** The lead's natural width, what it would take uncut. */
  readonly lead: number
  /** The glance's natural width, on one line; 0 is a card with nothing to say at a glance. */
  readonly glance: number
  /** What else stands on the row, by width: the amount, the corner group. One with no width takes no gap. */
  readonly rest: readonly number[]
  readonly gap: number
}

export function glanceFits({ header, lead, glance, rest, gap }: GlanceRoom): boolean {
  if (glance <= 0) return false
  return widthOfRow([lead, glance, ...rest], gap) <= header
}

/** A row of parts a gap apart, uncut: each one's own width, the empty ones out. */
export function widthOfRow(parts: readonly number[], gap: number): number {
  const drawn = parts.filter((width) => width > 0)
  return drawn.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, drawn.length - 1)
}
