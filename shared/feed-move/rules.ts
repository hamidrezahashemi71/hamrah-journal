import { movesInDay } from '../card-kinds/index.ts'
import type { CardKindId } from '../card-kinds/types.ts'

/**
 * **What he may move in his day's list, and why not** (FEED-MOVE-1, D-1181; his rulings of 2026-11-30 13:40) — pure: the page
 * asks it before it offers, the server before it writes, and the server is the authority.
 *
 * - `NOT_HIS` — only what he writes moves (the registry's `moves`): what MetaTrader wrote stands at its own time.
 * - `NESTED` — drawn under another card, wherever that card is: it is taken out first.
 * - `HOLDS_RECORD` — a record hangs under it at any depth: the move would carry it past other records. On the server `kindsUnder`
 *   walks every state and every day, so a trade in the bin counts: it comes back under this same card.
 *
 * The other two are the route's: `DAY_CHANGED` — the two cards he dropped between are not neighbours any more — and `NO_ROOM`.
 */
export const MOVE_REFUSALS = ['NOT_HIS', 'NESTED', 'HOLDS_RECORD', 'DAY_CHANGED', 'NO_ROOM'] as const
export type MoveRefusal = (typeof MOVE_REFUSALS)[number]

export function moveRefusal(card: { readonly kind: CardKindId; readonly attached_to_card_id: string | null }, kindsUnder: readonly CardKindId[]): Extract<MoveRefusal, 'NOT_HIS' | 'NESTED' | 'HOLDS_RECORD'> | null {
  if (!movesInDay(card.kind)) return 'NOT_HIS'
  if (card.attached_to_card_id !== null) return 'NESTED'
  return kindsUnder.every(movesInDay) ? null : 'HOLDS_RECORD'
}
