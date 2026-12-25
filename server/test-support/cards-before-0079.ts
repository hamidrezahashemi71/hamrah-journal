import type { Card } from '../../shared/schemas/card.ts'
import { rowOfCard } from '../repository/card-columns.ts'
import { cardBefore0087 } from './cards-before-0087.ts'

export { CARD_COLUMNS_OF_0087 } from './cards-before-0087.ts' // with this file's, for `fixtures.ts` — at 250
export { CARD_COLUMNS_OF_0091 } from './cards-before-0091.ts'
export { CARD_COLUMNS_OF_0096 } from './cards-before-0096.ts'

/**
 * 0079's three (PLAN-CANCEL-1A): a #plan's structural cancel, its reason, and its own expiry on the broker's clock.
 *
 * In a file of its own because `cards-before-0026.ts` sits on the ~250 rule; its `cardBefore0071` — the chain's newest
 * link until now — drops these first, so every older shape drops them too.
 */
export const CARD_COLUMNS_OF_0079: readonly string[] = ['structural_cancel_price_scaled', 'structural_cancel_reason', 'plan_expiry_broker_minute']

/** A card as the table holds it **before migration 0079**, for the migration tests that stop at 0078 or earlier. */
export function cardBefore0079(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0087(card)).filter(([column]) => !CARD_COLUMNS_OF_0079.includes(column)))
}

/** **A card written into a journal that stops at 0078** — 0079's own migration test, as `insertCardBefore0071`. */
export function insertCardBefore0079(db: { prepare: (sql: string) => { run: (row: Record<string, unknown>) => unknown } }, card: Card): Card {
  const row = cardBefore0079(rowOfCard(card))
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  return card
}
