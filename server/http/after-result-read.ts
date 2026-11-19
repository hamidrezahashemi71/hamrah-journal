import { afterResultsOf } from '../../shared/after-result/answers.ts'
import type { AfterResultFact } from '../../shared/schemas/after-result.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { tradeStamps, type StampInput, type TradeStamps } from '../../shared/trade-stamps/stamps.ts'
import type { Db } from '../db/connection.ts'
import { entryTriggersOfCards } from '../repository/entry-triggers.ts'
import { listSettledCards, listSettlingCards } from '../repository/settling-cards.ts'
import { readStampInput, stampsOfDay, withAllLegs } from './trade-stamps-input.ts'

/**
 * **The closing results filed on a day, and his answers at each** (HOUG-1 items 1 + 6, D-1024) — reads only, composed
 * here; `shared/after-result/answers.ts` decides. What the dialog's read asks of today, and what the day read draws
 * under each closing result of any day.
 *
 * It reads the window the day's stamps read (`readStampInput`: the trades of the tab and the days around it, every card
 * that settles one, the moods, the plans) — the day read passes the one it already has, so nothing is read twice. A
 * position opened before that window and closed on the day is read by id: its trade with every leg of its position, and
 * their closes, one query each, and its stamps on its own day. One read per query, never one per card (D-036).
 */
const byId = <T extends Pick<Card, 'id'>>(cards: readonly T[]): T[] => [...new Map(cards.map((card) => [card.id, card])).values()]

export function afterResultsOfDay(db: Db, accountId: string, day: string, given?: StampInput): AfterResultFact[] {
  const input = given ?? readStampInput(db, accountId, day)
  const results = input.settling.filter((card) => card.day === day)
  if (results.length === 0) return []

  const held = new Set(input.trades.map((trade) => trade.id))
  // Each with every other leg of its position (`withAllLegs`), so a pyramid opened days before is judged whole.
  const older = withAllLegs(db, accountId, listSettledCards(db, accountId, [...new Set(results.flatMap((card) => (card.settles_card_id === null || held.has(card.settles_card_id) ? [] : [card.settles_card_id])))]))
    .filter((card) => !held.has(card.id))
  const trades = byId([...input.trades, ...older])
  const settling = byId([...input.settling, ...listSettlingCards(db, accountId, older.map((card) => card.id))])
  const stamps = new Map<string, TradeStamps>([...tradeStamps(input), ...olderStamps(db, accountId, older)])

  const facts = afterResultsOf({
    trades, settling, moods: input.moods,
    triggers: entryTriggersOfCards(db, trades.map((card) => card.id)),
    planAges: new Map([...stamps].map(([id, stamp]) => [id, stamp.plan_age_min])),
  })
  return facts.filter((fact) => fact.day === day)
}

/** The stamps of trades filed before the window, each read on its own day — one read per such day, never per card. */
function olderStamps(db: Db, accountId: string, older: readonly Card[]): [string, TradeStamps][] {
  const days = [...new Set(older.map((card) => card.day))]
  return days.flatMap((day) => Object.entries(stampsOfDay(db, accountId, older.filter((card) => card.day === day))))
}
