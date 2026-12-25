import type { Card } from '../../shared/schemas/card.ts'
import { rowOfCard } from '../repository/card-columns.ts'

/** 0096's two (PLAN-PARTS-2): a #plan's second target and its first half's lots. `cardBefore0091` drops them first, so every older shape does. */
export const CARD_COLUMNS_OF_0096: readonly string[] = ['target2_price_scaled', 'part1_lots_hundredths']

/** A card as the table holds it **before migration 0096**, for the migration tests that stop between 0091 and 0095. */
export function cardBefore0096(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(card).filter(([column]) => !CARD_COLUMNS_OF_0096.includes(column)))
}

/** **A card written into a journal that stops between 0091 and 0095** — as `insertCardBefore0091`, one link on. */
export function insertCardBefore0096(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  const row = cardBefore0096(rowOfCard(card))
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  return card
}
