import { oneRFrom } from '../plan-build/formulas.ts'
import type { Card } from '../schemas/card.ts'
import type { PlanToWatch } from './evaluate.ts'

/**
 * **A #plan's stored rules, as the engine reads them** (D-860). Pure. Null for a card with no symbol or side — nothing
 * about it can be beyond a level.
 *
 * - Every time is on the BROKER's clock, the bars' own: `brokerOffsetMinutes` is the broker's distance from UTC.
 * - **1R is the figure the card prints** — `oneRFrom` on the plan's own entry and stop, as «قواعد اجرا» draws it; a stop
 *   he moved on the plan moves it. Only with a 1R action, an entry and a stop.
 * - **The exit is his clock's** (`exit_by_minute`, R7's hours): that minute on the plan's own day, his offset from UTC
 *   `localOffsetMinutes`, turned into the broker's clock.
 */
export function planToWatch(card: Card, brokerOffsetMinutes: number, localOffsetMinutes: number): PlanToWatch | null {
  if (card.symbol === null || card.direction === null) return null
  const toBroker = (unix: number): number => unix + brokerOffsetMinutes * 60
  const oneR = card.at_1r_action === null || card.entry_price_scaled === null || card.stop_price_scaled === null
    ? null
    : oneRFrom(card.entry_price_scaled, card.stop_price_scaled)
  return {
    side: card.direction,
    invalidation: card.invalidation_kind === null || card.invalidation_level_scaled === null ? null : { rule: card.invalidation_kind, levelScaled: card.invalidation_level_scaled },
    oneRScaled: oneR !== null && oneR > 0 ? oneR : null,
    leg2: card.leg2_condition === 'FRESH_M5_SIGNAL',
    exitAt: card.exit_by_minute === null ? null : toBroker(Date.parse(`${card.day}T00:00:00Z`) / 1000 + (card.exit_by_minute - localOffsetMinutes) * 60),
    writtenAt: toBroker(Math.floor(Date.parse(card.created_at) / 1000)),
  }
}
