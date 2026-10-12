/**
 * 0026's four (EXIT-PRICE part 2): a closed trade's two extremes, its average exit, and the bars they were read from.
 *
 * In a file of its own because `fixtures.ts` sits on the ~250 rule; `fixtures.ts` chains its own `cardBefore00NN`
 * helpers through `cardBefore0026`, so every older shape drops these too.
 */
export const CARD_COLUMNS_OF_0026: readonly string[] = ['mfe_price_scaled', 'mae_price_scaled', 'avg_exit_price_scaled', 'excursion_timeframe']

/** 0028's one (UX-5): how much of the position a result's closing deal closed. */
export const CARD_COLUMNS_OF_0028: readonly string[] = ['closed_volume_lots_hundredths']

/** A card as the table holds it **before migration 0028**, for the migration tests that stop at 0026 or 0027. */
export function cardBefore0028(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(card).filter(([column]) => !CARD_COLUMNS_OF_0028.includes(column)))
}

/** A card as the table holds it **before migration 0026**, for the migration test that stops at 0025. */
export function cardBefore0026(card: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardBefore0028(card)).filter(([column]) => !CARD_COLUMNS_OF_0026.includes(column)))
}
