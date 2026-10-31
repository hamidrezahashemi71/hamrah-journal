import { morningSymbolOf, parseMorningBlock, type MorningZone } from '../ai/morning.ts'
import { parseScenario, type Scenario } from '../ai/scenario.ts'

/**
 * **What an answer of Claude's offers «ساخت #plan»** (PLAN-3 item 2, D-839). Pure, and one function for every side —
 * the #analysis card's buttons (from the day read), «گفت‌وگو»'s, and the server's read at the press — so a button is
 * offered exactly when the press can be answered.
 *
 * One chat scenario (AI-1A's block: its side Claude's), or the morning card's zones (AI-1B's block: the side his
 * press, «#plan خرید» / «#plan فروش» — never guessed, owner's ruling 2026-10-30). The morning answer's symbol is named
 * by the question row before it (D-807).
 */
export type PlanOffer =
  | { readonly holds: 'SCENARIO'; readonly symbol: string; readonly scenario: Scenario }
  | { readonly holds: 'ZONES'; readonly symbol: string; readonly zones: readonly MorningZone[] }

export function planOfferOf(answer: string, question: string | null): PlanOffer | null {
  const scenario = parseScenario(answer)
  if (scenario !== null) return { holds: 'SCENARIO', symbol: scenario.symbol, scenario }
  const block = parseMorningBlock(answer)
  const symbol = question === null ? null : morningSymbolOf(question)
  return block === null || symbol === null ? null : { holds: 'ZONES', symbol, zones: block.zones }
}

/** One item of an offer: the scenario (item 0), or the morning card's zone at that place. */
export interface OfferItem {
  readonly symbol: string
  readonly scenario: Scenario | null
  readonly zone: MorningZone | null
}

export function offerItem(offer: PlanOffer, item: number): OfferItem | null {
  if (offer.holds === 'SCENARIO') return item === 0 ? { symbol: offer.symbol, scenario: offer.scenario, zone: null } : null
  const zone = offer.zones[item]
  return zone === undefined ? null : { symbol: offer.symbol, scenario: null, zone }
}

/**
 * A saved #analysis card's offer, as the day read carries it: the answer it was saved from, and what it offers — or,
 * `message_id` null, the scenario he wrote in the card itself (UX-7 item 8, D-843), read by the same parser.
 */
export interface CardPlanOffer {
  readonly message_id: string | null
  readonly offer: PlanOffer
}
