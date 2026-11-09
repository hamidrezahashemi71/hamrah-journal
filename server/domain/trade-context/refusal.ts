import { getCardKind, type CardKindId } from '../../../shared/card-kinds/index.ts'

/** What the route reads of a card to decide whether it may take the five answers. */
export interface AskedCard {
  readonly kind: CardKindId
  readonly mt5_ticket: string | null
  readonly mt5_position_ticket: string | null
}

/**
 * **Why a card may not take the five context answers, or null** (SMB7-B, D-935) — pure, so the route's rule is a table of
 * cases. The kind must ask (the registry's `contextAsk`: the #trade alone — never a #plan, and a #live inherits
 * nothing), and MetaTrader must hold it (a ticket behind it — the rule `shared/trade-open.ts` starts from: a trade he
 * typed is never open, so it was never offered). Whether it is STILL open is not asked: the offer is open-only (his
 * ruling R1), but a flow he started while it was open may finish after the close, and those answers are kept (UX rule
 * 4). The mechanical player's trades are refused where every owner write to a card is (`refuseOwnerOnTwinCard`).
 */
export function contextRefusal(card: AskedCard): string | null {
  if (getCardKind(card.kind).contextAsk === 'none') return 'this kind of card is never asked the five context questions'
  if (card.mt5_ticket === null && card.mt5_position_ticket === null) return 'a trade MetaTrader does not hold is never asked the five context questions'
  return null
}
