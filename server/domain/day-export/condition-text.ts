import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'

/**
 * **A plan's rules that fired, as the AI package writes them** (SIG-A engine, D-860) — so the review can tell a plan
 * invalidated before its exit from one that held. The broker's clock, as the stop and target moves are written; the
 * level each was judged against, and the bar or quote that crossed it, at the scale stored with it.
 */
const at = (time: number): string => brokerStampIso(time).slice(11, 16)

function sentence(event: PlanConditionEvent): string {
  const price = (scaled: number | null): string => (scaled === null ? '—' : formatScaled(scaled, event.price_scale))
  const below = event.side === 'LONG' ? 'below' : 'above'
  const bar = event.bar_time === null ? '' : at(event.bar_time)
  if (event.condition === 'INVALIDATION' && event.invalidation_kind === 'M5_CLOSE_BEYOND') {
    return `invalidation — the ${bar} M5 bar closed ${below} ${price(event.level_scaled)}, at ${price(event.price_scaled)}`
  }
  if (event.condition === 'INVALIDATION') return `invalidation — the ${bar} M1 bar traded ${below} ${price(event.level_scaled)}, to ${price(event.price_scaled)}`
  if (event.condition === 'ONE_R') return `1R ${price(event.level_scaled)} reached — ${event.side === 'LONG' ? 'bid' : 'ask'} ${price(event.price_scaled)}`
  if (event.condition === 'LEG2') return `leg 2 — a fresh M5 ${event.side === 'LONG' ? 'buy' : 'sell'} signal, the ${bar} bar, E1 ${price(event.price_scaled)}`
  // PLAN-CANCEL-1A (0079): the level touched, on the side it was judged on — the M1 bar's low (at or below) or high (at or above).
  if (event.condition === 'STRUCTURAL_CANCEL') return `structural cancel — the ${bar} M1 bar touched ${price(event.level_scaled)} (${event.cancel_when === 'GE' ? 'at or above' : 'at or below'}), at ${price(event.price_scaled)}`
  return 'exit time reached'
}

/** `Rule fired (broker time): invalidation — the 12:10 M5 bar closed below 4151.000, at 4150.005; 12:15` — one per rule. */
export function conditionFacts(events: readonly PlanConditionEvent[]): string[] {
  return events.map((event) => `Rule fired (broker time): ${sentence(event)}; ${at(event.fired_time)}`)
}
