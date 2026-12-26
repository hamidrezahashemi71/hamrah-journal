import type { Card } from '../schemas/card.ts'
import type { MoodRow } from '../trade-stamps/broker-wall.ts'

/**
 * **Which #result closed a position — the one the questions after a result are asked at** (HOUG-1 items 1 + 6, the
 * owner's rulings of 2026-11-19). Pure: no SQL, no clock (rule 8). Names no kind: a card that settles another is found
 * by its link, as `closedParts` finds it.
 *
 * - **A position** is a trade and the later legs of its pyramid (`pyramid_id`, the `DEAL:` ticket of leg 1 — which leg 1
 *   holds as its own `mt5_ticket`), asked about on its first leg. Only one MetaTrader holds — a ticket behind the first
 *   leg (`shared/trade-open.ts`'s first rule): a trade he typed is settled by no synced result, so nothing could say it
 *   closed.
 * - **Its closes** are the given settling cards of any of its legs — the caller passes the live ones — in the order they
 *   happened (`Date.parse`: the instants carry their own offsets), then by id.
 * - **The closing one** is the close at which the running closed volume reaches the legs' total — or the first close
 *   when either side of that sum is not known: a close that does not say its volume, or a leg that does not, closes it
 *   as far as this knows (`isOpenTrade`'s and `mayGoLive`'s rule). So the LAST part of a split close is the closing
 *   result — the case «حالت الان؟» missed until now, when no part of one asked (`closedPart`: every part is a part).
 *
 * A position is closed once: a close after the closing one (a correction, a card typed late) is never a second.
 */
export type ClosingTrade = Pick<Card, 'id' | 'pyramid_id' | 'leg_index' | 'mt5_ticket' | 'mt5_position_ticket' | 'volume_lots_hundredths'>
export type ClosingCard = Pick<Card, 'id' | 'occurred_at' | 'settles_card_id' | 'closed_volume_lots_hundredths'>

/** The position a trade belongs to: its pyramid's id, else its own ticket — which leg 1 shares — else the card. */
const positionKey = (trade: ClosingTrade): string => trade.pyramid_id ?? trade.mt5_ticket ?? trade.id

/**
 * Its legs in order, the first leg first: the lowest `leg_index` (a trade outside a pyramid counts as leg 1), then the one whose
 * deal opened the pyramid — a two-target plan's halves are both leg 1 (D-1241) —, then by id.
 */
const opened = (trade: ClosingTrade): boolean => trade.mt5_ticket !== null && trade.mt5_ticket === trade.pyramid_id
const inLegOrder = <T extends ClosingTrade>(legs: readonly T[]): T[] =>
  [...legs].sort((a, b) => (a.leg_index ?? 1) - (b.leg_index ?? 1) || Number(opened(b)) - Number(opened(a)) || a.id.localeCompare(b.id))

const inTimeOrder = (a: ClosingCard, b: ClosingCard): number => Date.parse(a.occurred_at) - Date.parse(b.occurred_at) || a.id.localeCompare(b.id)

/** The closing close of one position, or none while it is still open. */
function closingOf(legs: readonly ClosingTrade[], settling: readonly ClosingCard[]): ClosingCard | null {
  const ids = new Set(legs.map((leg) => leg.id))
  const closes = settling.filter((card) => card.settles_card_id !== null && ids.has(card.settles_card_id)).sort(inTimeOrder)
  const volumes = legs.map((leg) => leg.volume_lots_hundredths)
  const total = volumes.includes(null) ? null : volumes.reduce<number>((sum, volume) => sum + (volume ?? 0), 0)
  let closed = 0
  for (const close of closes) {
    if (total === null || close.closed_volume_lots_hundredths === null) return close
    closed += close.closed_volume_lots_hundredths
    if (closed >= total) return close
  }
  return null
}

/**
 * **Every closing result among the given cards, with every leg of its position** — keyed by the result's id, the legs in
 * leg order, the first leg first (UX-12 item 8, D-1094: each leg takes the answer, so the dialog must know them all).
 */
export function closingPositions<T extends ClosingTrade>(trades: readonly T[], settling: readonly ClosingCard[]): ReadonlyMap<string, readonly T[]> {
  const positions = new Map<string, T[]>()
  for (const trade of trades) {
    const key = positionKey(trade)
    positions.set(key, [...(positions.get(key) ?? []), trade])
  }
  const found = new Map<string, readonly T[]>()
  for (const legs of positions.values()) {
    const ordered = inLegOrder(legs)
    const first = ordered[0]
    if (first === undefined || (first.mt5_ticket === null && first.mt5_position_ticket === null)) continue
    const close = closingOf(legs, settling)
    if (close !== null) found.set(close.id, ordered)
  }
  return found
}

/** **Every closing result among the given cards**, keyed by the result's id, naming its position's first leg. */
export function closingResults(trades: readonly ClosingTrade[], settling: readonly ClosingCard[]): ReadonlyMap<string, string> {
  const found = new Map<string, string>()
  for (const [resultId, legs] of closingPositions(trades, settling)) {
    const first = legs[0]
    if (first !== undefined) found.set(resultId, first.id)
  }
  return found
}

/** **When a leg closed**: the latest of the given closes that settles it, or null — a netting close settles leg 1 only. */
export function legClosedAt(leg: Pick<ClosingTrade, 'id'>, settling: readonly ClosingCard[]): string | null {
  const closes = settling.filter((card) => card.settles_card_id === leg.id).sort(inTimeOrder)
  return closes.at(-1)?.occurred_at ?? null
}

/**
 * **His answer to «حالت الان؟» at this result**: the first mood he set on the result's tab at or after its instant — this
 * press or the header's (D-669 b, UX-9 item 2's predicate; `day_moods.broker_day` is the tab, 0038). Compared as instants,
 * never as strings: the rows are UTC, the result carries his offset. None set since: unanswered.
 */
export function moodAfter(moods: readonly MoodRow[], result: Pick<Card, 'account_id' | 'day' | 'occurred_at'>): MoodRow | null {
  const closedMs = Date.parse(result.occurred_at)
  let found: MoodRow | null = null
  for (const row of moods) {
    if (row.account_id !== result.account_id || row.broker_day !== result.day) continue
    const atMs = Date.parse(row.at)
    if (atMs >= closedMs && (found === null || atMs < Date.parse(found.at))) found = row
  }
  return found
}
