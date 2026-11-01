import type { PlanCondition } from '../schemas/plan-condition.ts'
import type { InvalidationKind } from '../schemas/plan-rules.ts'
import type { Direction } from '../schemas/primitives.ts'
import { M1_SECONDS, M5_SECONDS, settledM5FromM1, settledOnly, type OhlcBar } from '../sp2l/bars.ts'
import { detectSp2l } from '../sp2l/detect.ts'

/**
 * **What a #plan's if-then rules met in the market** — SIG-A's condition engine (the owner's amendment of 2026-10-30,
 * D-860). Pure: the pass reads the plan, the bars, the position and the quote, and this says which rule fired, on which
 * bar, at which minute. Nothing here acts — a trigger is a line to read, never an order or a stop move (D-388).
 *
 * **Only settled bars** (R4, `data-integrity-reviewer` on SIG-A, D-859): the bars are a window read through the minute now
 * forming, and a bar counts only once a later bar follows it — `settledOnly` for M1, `settledM5FromM1` for M5. The host's
 * clock never decides whether a bar is complete. Only what printed after the plan was written counts: a rule written in
 * advance is about what comes next — an M5 bar closing after the save, an M1 bar opening at or after it.
 *
 * | rule | fires on | stored minute |
 * |---|---|---|
 * | invalidation, M5 close | the first settled M5 bar closing strictly beyond the level, on the losing side | its close |
 * | invalidation, trades | the first settled M1 bar, opening at or after the save, whose low (LONG) / high (SHORT) is strictly beyond the level | its close |
 * | 1R | the quote: the bid at or above 1R for a LONG, the ask at or below it for a SHORT — an open position only | the quote's minute |
 * | leg 2 | `detectSp2l`, the one implementation, on settled M5 bars and the plan's side, its signal bar opening at or after the fill — an open position only | the key bar's close |
 * | exit by time | his exit minute on the plan's day — a rule of the clock, not of a bar | that minute |
 */

export interface PlanToWatch {
  readonly side: Direction
  readonly invalidation: { readonly rule: InvalidationKind; readonly levelScaled: number } | null
  /** The 1R price the card prints (`oneRFrom`), when the plan has a 1R action and both an entry and a stop. */
  readonly oneRScaled: number | null
  /** Its leg-2 rule is «only with a fresh M5 signal in direction». */
  readonly leg2: boolean
  /** His exit minute on the plan's day, broker clock — null when the plan has none. */
  readonly exitAt: number | null
  /** When the plan was written, broker clock, whole seconds. */
  readonly writtenAt: number
}

export interface MarketNow {
  /** MetaTrader's M1 bars read through the minute now forming, ascending — null when they could not be read. */
  readonly bars: readonly OhlcBar[] | null
  /** The position the plan leads to, while MetaTrader holds it open: when it opened, broker clock. */
  readonly position: { readonly openedAt: number } | null
  /** The quote read this minute, broker clock — null when none was read. */
  readonly quote: { readonly bid: number; readonly ask: number; readonly time: number } | null
  /** Now, broker clock — read for the exit time only. */
  readonly brokerNow: number
}

export interface Trigger {
  readonly condition: PlanCondition
  readonly invalidation_kind: InvalidationKind | null
  readonly fired_time: number
  readonly bar_time: number | null
  readonly level_scaled: number | null
  readonly price_scaled: number | null
}

/** Strictly beyond `level` on the plan's losing side: below for a LONG, above for a SHORT. Equal is not beyond. */
const losing = (price: number, level: number, side: Direction): boolean => (side === 'LONG' ? price < level : price > level)

const minuteOf = (time: number): number => time - (time % M1_SECONDS)

/** Each rule not fired yet that fires now, in the table's order. `fired` holds the ones already kept. */
export function triggersOf(plan: PlanToWatch, market: MarketNow, fired: ReadonlySet<PlanCondition>): readonly Trigger[] {
  const found = [
    fired.has('INVALIDATION') ? null : invalidation(plan, market.bars),
    fired.has('ONE_R') ? null : oneR(plan, market),
    fired.has('LEG2') ? null : leg2(plan, market),
    fired.has('EXIT_BY_TIME') ? null : exitByTime(plan, market.brokerNow),
  ]
  return found.filter((trigger): trigger is Trigger => trigger !== null)
}

function invalidation(plan: PlanToWatch, bars: readonly OhlcBar[] | null): Trigger | null {
  if (plan.invalidation === null || bars === null) return null
  const { rule, levelScaled } = plan.invalidation
  const m5 = rule === 'M5_CLOSE_BEYOND'
  const size = m5 ? M5_SECONDS : M1_SECONDS
  const settled = m5 ? settledM5FromM1(bars) : settledOnly(bars)
  const priceOf = (bar: OhlcBar): number => (m5 ? bar.close : plan.side === 'LONG' ? bar.low : bar.high)
  // An M5 rule judges the close, which comes after the save when the bar closes after it. An M1 rule judges the bar's
  // extreme, which may have printed before the save inside the save's own minute: only a bar opening at or after the save
  // counts (`data-integrity-reviewer`, D-866).
  const counts = (candidate: OhlcBar): boolean => (m5 ? candidate.time + size > plan.writtenAt : candidate.time >= plan.writtenAt)
  const bar = settled.find((candidate) => counts(candidate) && losing(priceOf(candidate), levelScaled, plan.side))
  if (bar === undefined) return null
  return { condition: 'INVALIDATION', invalidation_kind: rule, fired_time: bar.time + size, bar_time: bar.time, level_scaled: levelScaled, price_scaled: priceOf(bar) }
}

function oneR(plan: PlanToWatch, market: MarketNow): Trigger | null {
  if (plan.oneRScaled === null || market.position === null || market.quote === null) return null
  const price = plan.side === 'LONG' ? market.quote.bid : market.quote.ask
  const reached = plan.side === 'LONG' ? price >= plan.oneRScaled : price <= plan.oneRScaled
  if (!reached) return null
  return { condition: 'ONE_R', invalidation_kind: null, fired_time: minuteOf(market.quote.time), bar_time: null, level_scaled: plan.oneRScaled, price_scaled: price }
}

function leg2(plan: PlanToWatch, market: MarketNow): Trigger | null {
  const last = market.bars?.at(-1)
  if (!plan.leg2 || market.position === null || market.bars === null || last === undefined) return null
  const openedAt = market.position.openedAt
  // Every settled M5 bar has closed by the last bar read; the detector's own M1 filter then keeps them all.
  const hit = detectSp2l(settledM5FromM1(market.bars), last.time, [plan.side]).find((candidate) => candidate.signal_time >= openedAt)
  if (hit === undefined) return null
  return { condition: 'LEG2', invalidation_kind: null, fired_time: hit.key_time + M5_SECONDS, bar_time: hit.signal_time, level_scaled: null, price_scaled: hit.e1_scaled }
}

function exitByTime(plan: PlanToWatch, brokerNow: number): Trigger | null {
  // A plan written after its own exit time has nothing to be told: the rule was over before it existed.
  if (plan.exitAt === null || plan.exitAt <= plan.writtenAt || brokerNow < plan.exitAt) return null
  return { condition: 'EXIT_BY_TIME', invalidation_kind: null, fired_time: plan.exitAt, bar_time: null, level_scaled: null, price_scaled: null }
}
