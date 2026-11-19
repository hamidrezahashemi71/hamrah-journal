import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../../shared/broker-day.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { numberOfTicket } from '../../shared/live-guard/facts.ts'
import { tradeStamps, type StampInput, type TradeStamps } from '../../shared/trade-stamps/stamps.ts'
import type { Db } from '../db/connection.ts'
import { isTrade } from '../domain/day-review/input.ts'
import { getAccount } from '../repository/accounts.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listLegsOfPositions } from '../repository/pyramid-facts.ts'
import { listAllSetups } from '../repository/setups.ts'
import { listCardsInDays, listCardsOfPositions, listTicketedCards } from '../repository/card-batch.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { listDayMoodsIn } from '../repository/day-moods.ts'
import { listExecutorPositions } from '../repository/executor-orders.ts'
import { listSettledCards, listSettlingCards } from '../repository/settling-cards.ts'

/**
 * **What a day's trade stamps are computed from** (GREEN-1, D-657) — reads only, composed here as `day-review-input.ts`
 * composes the review's; `shared/trade-stamps` decides.
 *
 * His day is ahead of the broker's, so the tab `day` holds trades of the broker's `day − 1` and `day`, and those broker
 * days' cards are filed on his `day − 1 … day + 1`. That window is read whole — every trade, and every card that
 * settles one — with the moods of the tab and the day before, the plans the trades were recorded from, a leg 1 filed
 * outside the window and the days around it, and the account's stored broker offsets. One query each, never one per card.
 */
const shift = (day: string, days: number): string => brokerDayOfUnix(brokerMidnight(day) + days * DAY_SECONDS)
const named = (ids: readonly (string | null)[]): string[] => [...new Set(ids.flatMap((id) => (id === null ? [] : [id])))]
const byId = (cards: readonly Card[]): Card[] => [...new Map(cards.map((card) => [card.id, card])).values()]

export function readStampInput(db: Db, accountId: string, day: string): StampInput {
  const tab = listCardsInDays(db, accountId, shift(day, -1), shift(day, 1))
  const inTab = tab.filter(isTrade)
  const held = new Set(inTab.map((card) => card.mt5_ticket))
  const missing = new Set(named(inTab.map((card) => card.pyramid_id)).filter((ticket) => !held.has(ticket)))
  const firstLegs = missing.size === 0 ? [] : listTicketedCards(db, accountId).filter((card) => isTrade(card) && missing.has(card.mt5_ticket ?? ''))
  // A leg 1 filed before the window is numbered among its own broker day's trades, so its days are read too — one
  // read per such day, never per card; without them it would read «trade 1» whatever came before (`data-integrity-reviewer`).
  const around = named(firstLegs.map((card) => card.day)).flatMap((leg1Day) => listCardsInDays(db, accountId, shift(leg1Day, -1), shift(leg1Day, 1)))
  const window = byId([...tab, ...around, ...firstLegs])
  const trades = withAllLegs(db, accountId, window.filter(isTrade))

  const settlingOfTrades = listSettlingCards(db, accountId, trades.map((card) => card.id))
  const settling = byId([...window.filter((card) => card.settles_card_id !== null), ...settlingOfTrades])
  const login = getAccount(db, accountId)?.mt5_account_number ?? null
  // SURVIVE-1: each leg's frozen «فردا» by its position, and the account's setup list — one read each (D-779, D-781).
  const positions = named(trades.map((card) => card.mt5_position_ticket))
  const legs = listLegsOfPositions(db, accountId, positions.map((ticket) => Number(numberOfTicket(ticket))))
  const allowed = getGuardSettings(db, accountId).allowed_setups

  return {
    trades,
    settling,
    plans: listSettledCards(db, accountId, named(trades.map((card) => card.from_plan_card_id))),
    moods: listDayMoodsIn(db, accountId, [shift(day, -1), day]),
    offsets: login === null ? [] : listOffsetsFor(db, accountId, login),
    executorPositions: listExecutorPositions(db, accountId), // «از پلن / دستی» (EXEC-1, D-710)
    survive: new Map(legs.map((leg) => [`POSITION:${String(leg.position_id)}`, leg.survive_state])),
    ...(allowed === null ? {} : { setupLock: { allowed, names: new Map(listAllSetups(db).map((setup) => [setup.id, setup.name])) } }),
  }
}

/**
 * **The trades with every other leg of their positions, wherever each is filed** (HOUG-1, data-integrity-reviewer's M1):
 * a pyramid held across days is judged whole — whether it is closed, and at which close — never on the legs the window
 * happened to hold. One query (`listCardsOfPositions`), by the positions' keys: a later leg's `pyramid_id`, leg 1's ticket.
 */
export function withAllLegs(db: Db, accountId: string, trades: readonly Card[]): Card[] {
  const keys = named(trades.flatMap((card) => [card.pyramid_id, card.mt5_ticket]))
  return byId([...trades, ...listCardsOfPositions(db, accountId, keys).filter(isTrade)])
}

/** The stamps of the given trades — the day's own — keyed by card id; a day with no trade reads nothing. */
export function stampsOfDay(db: Db, accountId: string, dayCards: readonly Card[], given?: StampInput): Record<string, TradeStamps> {
  const trades = dayCards.filter(isTrade)
  const [first] = trades
  if (first === undefined) return {}
  const all = tradeStamps(given ?? readStampInput(db, accountId, first.day))
  return Object.fromEntries(trades.flatMap((card) => { const stamps = all.get(card.id); return stamps === undefined ? [] : [[card.id, stamps]] }))
}
