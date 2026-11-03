import { pnlEffectMinor } from '../card-kinds/balance.ts'
import { getCardKind } from '../card-kinds/index.ts'
import { compareCards } from '../card-order.ts'
import type { Card } from '../schemas/card.ts'

/**
 * **The moments of a day that are its cards, and the card each belongs to** (MENTOR-1B) — the one reading the server
 * fires a tip from and the page places it by: a tip of AFTER_LOSS is drawn under the very #result that was the day's
 * first loss, so an impression needs no card column (no migration) and the two sides cannot disagree.
 *
 * Asked of the registry, never by a kind's name (rule 7): a card that settles another is a result, one recorded from
 * another a trade. Only the cards given — the day's, not in the bin — and in the day's own order (`compareCards`).
 *
 * - **A loss** is a settling card whose P/L (`pnlEffectMinor`) is below zero, counted once per trade it settles — two
 *   losing partial closes of one trade are one loss. The first is AFTER_LOSS, the second SECOND_LOSS_TODAY.
 * - **A planned win** is the first settling card in profit whose trade, among the day's cards, came from a plan and
 *   carries no mistake tag (the amendment). A trade of another day is not among them, so its win is none.
 * - **A trade with no plan** is the first trade MetaTrader filled (a ticket) that names no plan — a typed record is
 *   not a fill.
 */
export interface TipEvents {
  readonly AFTER_LOSS: string | null
  readonly SECOND_LOSS_TODAY: string | null
  readonly PLANNED_WIN: string | null
  readonly NO_PLAN_TRADE: string | null
}

export const NO_TIP_EVENTS: TipEvents = { AFTER_LOSS: null, SECOND_LOSS_TODAY: null, PLANNED_WIN: null, NO_PLAN_TRADE: null }

const settles = (card: Card): boolean => getCardKind(card.kind).settles !== null
const isTrade = (card: Card): boolean => getCardKind(card.kind).linkedFrom !== null

export function tipEventsOf(dayCards: readonly Card[]): TipEvents {
  const cards = dayCards.filter((card) => card.deleted_at === null).toSorted(compareCards)
  const lostTrades: string[] = []
  const losses: string[] = []
  let plannedWin: string | null = null
  for (const card of cards.filter(settles)) {
    const net = pnlEffectMinor(card)
    if (net === null || net === 0) continue
    const trade = card.settles_card_id
    if (net < 0) {
      const key = trade ?? card.id
      if (!lostTrades.includes(key)) { lostTrades.push(key); losses.push(card.id) }
    } else if (plannedWin === null && trade !== null) {
      const settled = cards.find((one) => one.id === trade && isTrade(one))
      if (settled !== undefined && settled.from_plan_card_id !== null && settled.mistake_tags === null) plannedWin = card.id
    }
  }
  const noPlan = cards.find((card) => isTrade(card) && card.from_plan_card_id === null && (card.mt5_ticket !== null || card.mt5_position_ticket !== null))
  return { AFTER_LOSS: losses[0] ?? null, SECOND_LOSS_TODAY: losses[1] ?? null, PLANNED_WIN: plannedWin, NO_PLAN_TRADE: noPlan?.id ?? null }
}
