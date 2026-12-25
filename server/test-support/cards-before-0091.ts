import type { Card } from '../../shared/schemas/card.ts'
import { rowOfCard } from '../repository/card-columns.ts'
import { cardBefore0096 } from './cards-before-0096.ts'

/** 0091's two (FEED-MOVE-1): where he moved a card to in its day's list. `cardBefore0087` drops them first, so every older shape does. */
export const CARD_COLUMNS_OF_0091: readonly string[] = ['moved_to_index', 'moved_to_at']

/** A card as the table holds it **before migration 0091**, for the migration tests that stop between 0087 and 0090. */
export function cardBefore0091(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0096(card)).filter(([column]) => !CARD_COLUMNS_OF_0091.includes(column)))
}

/** **A card written into a journal that stops between 0087 and 0090** — as `insertCardBefore0087`, one link on. */
export function insertCardBefore0091(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  const row = cardBefore0091(rowOfCard(card))
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  return card
}
