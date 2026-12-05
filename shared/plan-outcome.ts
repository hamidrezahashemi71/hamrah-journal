import type { Card } from './schemas/card.ts'
import { isOpenTrade } from './trade-open.ts'
import { tradeOutcome } from './trade-outcome.ts'

/**
 * **What became of a plan's trade** (UX-11 item 17, D-1065) — the one reading the plan's line and its ground share:
 *
 * - `none` — no trade recorded from it is on the day (`tradeOfPlan`'s rule: the same day, live);
 * - `open` — a trade, not yet closed whole: nothing settles it, or its closes add up to less than it opened
 *   (`isOpenTrade`), or it is a trade he typed that MetaTrader never held, whose close the journal cannot know;
 * - `closed` — closed whole: its net (`tradeOutcome`'s, the balance terms) and the latest day a close was filed on,
 *   which is the day whose balance veil hides the figure.
 *
 * Pure and derived on every read — nothing about it is stored (CLAUDE.md rule 2).
 */
export type PlanOutcome =
  | { readonly state: 'none' }
  | { readonly state: 'open' }
  | { readonly state: 'closed'; readonly net_minor: number; readonly last_day: string }

type PlanTrade = Pick<
  Card,
  | 'id' | 'kind' | 'day' | 'profit_minor' | 'loss_minor' | 'commission_minor' | 'swap_minor' | 'amount_minor' | 'entry_price_scaled'
  | 'stop_price_scaled' | 'volume_lots_hundredths' | 'mt5_ticket' | 'mt5_position_ticket'
>
type Settling = Pick<
  Card,
  'id' | 'kind' | 'profit_minor' | 'loss_minor' | 'commission_minor' | 'swap_minor' | 'amount_minor' | 'mt5_broker_time' | 'occurred_at' | 'day' | 'closed_volume_lots_hundredths'
>

const NONE: PlanOutcome = { state: 'none' }
const OPEN: PlanOutcome = { state: 'open' }
const ELSEWHERE: ResultTrade = { state: 'elsewhere' }

export function planOutcomeOf(trade: PlanTrade | null, settling: readonly Settling[]): PlanOutcome {
  if (trade === null) return NONE
  // The net needs no instrument (only R does), so none is passed: a symbol the account does not define still has a net.
  const outcome = tradeOutcome(trade, settling, undefined)
  if (outcome.state === 'open') return OPEN
  // A ticketed trade closed in part is still open; one he typed is never read as open (`isOpenTrade`) — but nothing
  // settles a typed trade (only the sync links a #result), so `tradeOutcome` above has already said open for it.
  if (isOpenTrade(trade, settling)) return OPEN
  const last_day = settling.reduce((latest, one) => (one.day > latest ? one.day : latest), trade.day)
  return { state: 'closed', net_minor: outcome.net_minor, last_day }
}

/**
 * **What became of a #result's trade** (UX-13 item 2, D-1151) — what its ground reads: `none`, it settles no trade (a close
 * he typed — closed by nature); `elsewhere`, it settles a trade the day on screen does not hold (none in his data: B4's
 * same-day rule, `settledTradeOf`); else that trade's own `PlanOutcome` — `closed` only once closed WHOLE.
 */
export type ResultTrade = PlanOutcome | { readonly state: 'elsewhere' }

export function resultTradeOf(result: Pick<Card, 'settles_card_id'>, trade: PlanTrade | null, settling: readonly Settling[]): ResultTrade {
  if (result.settles_card_id === null) return NONE
  if (trade === null) return ELSEWHERE
  return planOutcomeOf(trade, settling)
}
