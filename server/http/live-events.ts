import type { Card } from '../../shared/schemas/card.ts'
import { flatValue, type LiveEvent } from '../../shared/schemas/live-event.ts'
import type { Db } from '../db/connection.ts'
import { listImagesByCards } from '../repository/card-images.ts'
import { listRevisionsByIds } from '../repository/card-revisions.ts'
import { listSettledCards } from '../repository/settling-cards.ts'

/**
 * **What each #live of a day was born from** (LIVE-1) — `LiveEvent`, keyed by the #live's id; a #live whose revision a
 * restore could not put back (D-605) has no key, and shows its own text alone. Three queries for the whole day — the
 * revisions, the trades, their images — never one per card (D-036).
 */
export function liveEventsOf(db: Db, accountId: string, dayCards: readonly Card[]): Record<string, LiveEvent> {
  const lives = dayCards.filter((card) => card.live_revision_id !== null && card.live_of_card_id !== null)
  if (lives.length === 0) return {}
  const revisions = new Map(listRevisionsByIds(db, lives.flatMap((card) => (card.live_revision_id === null ? [] : [card.live_revision_id]))).map((one) => [one.id, one]))
  const tradeIds = [...new Set(lives.flatMap((card) => (card.live_of_card_id === null ? [] : [card.live_of_card_id])))]
  const trades = new Map(listSettledCards(db, accountId, tradeIds).map((trade) => [trade.id, trade]))
  const images = listImagesByCards(db, tradeIds)

  const events: Record<string, LiveEvent> = {}
  for (const live of lives) {
    const revision = live.live_revision_id === null ? undefined : revisions.get(live.live_revision_id)
    if (revision === undefined || live.live_of_card_id === null) continue
    const held = images[live.live_of_card_id] ?? []
    const trade = trades.get(live.live_of_card_id)
    events[live.id] = {
      at: revision.at,
      changes: revision.changes.filter((change) => change.field !== 'body').map((change) => ({ field: change.field, from: flatValue(change.from), to: flatValue(change.to) })),
      images: revision.images_added.flatMap((added) => held.filter((image) => image.file_path === added.path)),
      removed: revision.images_added.filter((added) => !held.some((image) => image.file_path === added.path)),
      trade: trade === undefined ? null : { id: trade.id, day: trade.day, occurred_at: trade.occurred_at, symbol: trade.symbol },
    }
  }
  return events
}
