import type { Card } from '../../shared/schemas/card.ts'
import { rowOfCard } from '../repository/card-columns.ts'
import { cardBefore0091 } from './cards-before-0091.ts'

/** 0087's one (DAY-PIN-1): a card's place among its day's tacked cards. `cardBefore0079` drops it first, so every older shape does. */
export const CARD_COLUMNS_OF_0087: readonly string[] = ['day_tack']

/** A card as the table holds it **before migration 0087**, for the migration tests that stop between 0079 and 0086. */
export function cardBefore0087(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0091(card)).filter(([column]) => !CARD_COLUMNS_OF_0087.includes(column)))
}

/** **A card written into a journal that stops between 0079 and 0086** — as `insertCardBefore0079`, one link on. */
export function insertCardBefore0087(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  const row = cardBefore0087(rowOfCard(card))
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  return card
}
