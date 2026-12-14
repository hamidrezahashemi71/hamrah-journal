import type { CardOrder } from '../../../shared/attach/thread.ts'
import { neighboursOf, type DrawnRow, type Neighbours } from './gap.ts'

/** As drawn on the screen: up is toward the top of the list, whichever way the day is turned. */
export const STEPS = ['up', 'down'] as const
export type Step = (typeof STEPS)[number]

/**
 * **One row up, one row down** (FEED-MOVE-1, D-1185) — the keyboard's way to the gap a drag would be dropped on, pure: past one
 * whole thread per press, whatever hangs under it and whoever wrote it. Null at that end of the list, and for a card that is
 * drawn under another.
 */
export function stepsFrom(rows: readonly DrawnRow[], cardId: string, order: CardOrder): Readonly<Record<Step, Neighbours | null>> {
  const roots = rows.filter(({ depth }) => depth === 0).map(({ card }) => card.id)
  const at = roots.indexOf(cardId)
  const others = roots.filter((id) => id !== cardId)
  /** The place among the others: `boundary` of them stand above it. */
  const gap = (boundary: number): Neighbours | null =>
    at === -1 || boundary < 0 || boundary > others.length ? null : neighboursOf(others[boundary - 1] ?? null, others[boundary] ?? null, order)
  return { up: gap(at - 1), down: gap(at + 1) }
}
