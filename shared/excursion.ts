import { sideOfDeal, type Deal } from './schemas/deal.ts'
import { EXCURSION_TIMEFRAME, type ExcursionFacts } from './schemas/excursion-facts.ts'
import type { Direction } from './schemas/primitives.ts'

/**
 * **How far a closed position went for him and against him** — EXIT-PRICE part 2 (D-474 … D-477).
 *
 * Two halves, both pure. `excursionWindow` and `excursionOf` turn a position's deals and its M1 bars into the four
 * figures a `#trade` stores, once, after its last exit. `tradeExcursion` turns those four back into what the outcome
 * line shows — MFE and MAE as a move and in R, and the exit efficiency — on every read, from the card as it stands
 * today.
 *
 * ## What the reading is made of (owner's rulings, 2026-10-12)
 *
 * - **Bid bars, as MetaTrader built them, with no spread arithmetic.** A sell is stopped and closed on the ask, which
 *   no bar holds, so between its fills a sell's adverse move can be understated by up to one spread and its favourable
 *   move overstated by one. Nothing here guesses a spread to correct that.
 * - **The position's own fills are points on the path**, every one of them: they are exact, and a sell's are on the
 *   ask. So a stopped-out trade never shows an adverse move smaller than the stop it was actually filled at.
 * - **The entry minute and the final-exit minute are not read from bars.** The first holds prices from before he was
 *   in and the last holds prices from after he was out; those two minutes contribute the fills alone. A spike inside
 *   either is therefore not seen, and a position opened and closed within one minute shows its fills only.
 *
 * ## Never money, never R-result
 *
 * Nothing here reads a `_minor` figure, and `shared/trade-outcome.ts` — which owns net and R — never names what this
 * stores (`shown-only-stops.test.ts`). R here is a price distance over the stop distance, `plannedRrHundredths`'s
 * shape: it is how far the market went, not what he made.
 */

const SECONDS_PER_MINUTE = 60
const HUNDREDTHS = 100
const BASIS_POINTS = 10_000

/** One M1 bar as the connector sends it: its opening minute on the broker's clock, and its two extremes. */
export interface ExcursionBar {
  readonly time: number
  readonly high_scaled: number
  readonly low_scaled: number
}

/** What of a deal the reading uses. Every `Deal` is one; the tests build these by hand. */
export type ExcursionDeal = Pick<Deal, 'entry' | 'price_scale' | 'price_scaled' | 'volume_lots_hundredths' | 'broker_time_unix'>

/** Why there is no reading. Each leaves the card blank, for a later sync to try again. */
export type NoExcursion =
  | 'no-opening-deal' // the history read did not reach back to the entry — or to every opening of the position
  | 'still-open' // the closing deals do not yet cover what was opened
  | 'unsupported-deal' // a reversal: one deal that closes and opens, which this account's hedging mode never makes
  | 'scale-differs' // a deal or the bars are not in the instrument's scale; no price is converted between scales
  | 'no-bars' // whole minutes lie between entry and exit, and MetaTrader returned no bar for any of them
  | 'bar-outside-window' // a bar from outside what was asked: the bound was misread, so the answer is not trusted

export type ExcursionWindow =
  | { readonly state: 'cannot'; readonly reason: NoExcursion }
  /** Bars to ask for: the opening minute of the first and of the last whole minute, both inclusive. */
  | { readonly state: 'bars'; readonly from: number; readonly to: number }
  /** Opened and closed within one minute, or in two adjacent ones: no whole minute between them. */
  | { readonly state: 'fills-only' }

const minuteOf = (unix: number): number => unix - (unix % SECONDS_PER_MINUTE)

function exact(value: number, what: string): number {
  if (!Number.isSafeInteger(value)) throw new Error(`${what} is not exactly representable: ${String(value)}`)
  return value
}

/**
 * **Whether the position is fully closed, and which whole minutes lie strictly between its entry and its last exit.**
 *
 * `deals` is every deal of ONE position — the caller filters by `position_id`. Closed is the deals' own arithmetic:
 * the volume closed covers the volume opened. That is also what makes this "after the last exit": a partial close
 * leaves the position `still-open` and the card blank.
 */
export function excursionWindow(deals: readonly ExcursionDeal[]): ExcursionWindow {
  if (deals.some((deal) => sideOfDeal(deal.entry) === null)) return { state: 'cannot', reason: 'unsupported-deal' }
  const openings = deals.filter((deal) => sideOfDeal(deal.entry) === 'opening')
  const closings = deals.filter((deal) => sideOfDeal(deal.entry) === 'closing')
  if (openings.length === 0) return { state: 'cannot', reason: 'no-opening-deal' }

  const volumeOf = (list: readonly ExcursionDeal[]): number => list.reduce((sum, deal) => sum + deal.volume_lots_hundredths, 0)
  if (closings.length === 0 || volumeOf(closings) < volumeOf(openings)) return { state: 'cannot', reason: 'still-open' }
  // More closed than was opened: an opening is missing from the deals in hand, and the window would start too late —
  // an understated reading that, written once, would never be corrected (`data-integrity-reviewer`, N1).
  if (volumeOf(closings) > volumeOf(openings)) return { state: 'cannot', reason: 'no-opening-deal' }

  const from = minuteOf(Math.min(...openings.map((deal) => deal.broker_time_unix))) + SECONDS_PER_MINUTE
  const to = minuteOf(Math.max(...closings.map((deal) => deal.broker_time_unix))) - SECONDS_PER_MINUTE
  return from > to ? { state: 'fills-only' } : { state: 'bars', from, to }
}

export type ExcursionReading =
  | { readonly ok: true; readonly facts: ExcursionFacts }
  | { readonly ok: false; readonly reason: NoExcursion }

export interface ExcursionInput {
  readonly direction: Direction
  /** The instrument's scale: what the card's own prices are in, and what every deal and bar must be in too. */
  readonly priceScale: number
  /** Every deal of the one position. */
  readonly deals: readonly ExcursionDeal[]
  /** The bars read for `excursionWindow`'s answer, with the scale they came in; null when it asked for none. */
  readonly bars: { readonly price_scale: number; readonly bars: readonly ExcursionBar[] } | null
}

/**
 * **The four figures, or why not.** The window is derived again here rather than passed in, so the bars are checked
 * against what these deals ask for and not against what a caller says it asked.
 */
export function excursionOf(input: ExcursionInput): ExcursionReading {
  const window = excursionWindow(input.deals)
  if (window.state === 'cannot') return { ok: false, reason: window.reason }
  if (input.deals.some((deal) => deal.price_scale !== input.priceScale)) return { ok: false, reason: 'scale-differs' }

  const highs = input.deals.map((deal) => deal.price_scaled)
  const lows = [...highs]
  if (window.state === 'bars') {
    const read = input.bars
    if (read === null || read.bars.length === 0) return { ok: false, reason: 'no-bars' }
    if (read.price_scale !== input.priceScale) return { ok: false, reason: 'scale-differs' }
    if (read.bars.some((bar) => bar.time < window.from || bar.time > window.to)) return { ok: false, reason: 'bar-outside-window' }
    for (const bar of read.bars) {
      highs.push(bar.high_scaled)
      lows.push(bar.low_scaled)
    }
  }

  // Folded, not spread: a position held for months is more bars than a call takes arguments (N2).
  const highest = highs.reduce((most, one) => Math.max(most, one))
  const lowest = lows.reduce((least, one) => Math.min(least, one))
  const long = input.direction === 'LONG'
  return {
    ok: true,
    facts: {
      mfe_price_scaled: long ? highest : lowest,
      mae_price_scaled: long ? lowest : highest,
      avg_exit_price_scaled: averageExitScaled(input.deals.filter((deal) => sideOfDeal(deal.entry) === 'closing')),
      excursion_timeframe: EXCURSION_TIMEFRAME,
    },
  }
}

/** Volume-weighted, rounded half away from zero — both operands are positive, so `Math.round` is exactly that. */
function averageExitScaled(closings: readonly ExcursionDeal[]): number {
  const weighted = closings.reduce((sum, deal) => exact(sum + exact(deal.price_scaled * deal.volume_lots_hundredths, 'exit price × volume'), 'weighted exit'), 0)
  const volume = closings.reduce((sum, deal) => sum + deal.volume_lots_hundredths, 0)
  return Math.round(weighted / volume)
}

/** What the outcome line shows. A figure that cannot be said is null — never zero. */
export interface TradeExcursion {
  /** The favourable move in scaled price units, signed in his favour: `+768` is 7.68 for him on a 2-decimal symbol. */
  readonly mfe_move_scaled: number
  /** The adverse move on the same axis, so it is zero or negative: `-307` is 3.07 against him. */
  readonly mae_move_scaled: number
  /** The same two over the distance to the stop when set, in hundredths of R. Null without a stop when set. */
  readonly mfe_r_hundredths: number | null
  readonly mae_r_hundredths: number | null
  /** Realised move ÷ favourable move, in basis points: `4500` is 45%. Negative on a loss; null when it never went his way. */
  readonly exit_efficiency_bp: number | null
}

/** The columns of a `#trade` the derivation reads — the card satisfies it. */
export interface ExcursionTrade {
  readonly direction: Direction | null
  readonly entry_price_scaled: number | null
  readonly stop_price_scaled: number | null
  readonly mfe_price_scaled: number | null
  readonly mae_price_scaled: number | null
  readonly avg_exit_price_scaled: number | null
}

/** A magnitude over a positive divisor, rounded half away from zero, with the sign put back — and never `-0`. */
function ratio(signedScaled: number, factor: number, divisor: number): number {
  const magnitude = Math.round(exact(Math.abs(signedScaled) * factor, 'excursion ratio') / divisor)
  return signedScaled < 0 && magnitude !== 0 ? -magnitude : magnitude
}

/**
 * A move over the distance to the stop when set, in hundredths of R — rounded half away from zero, never `-0`, and
 * null when there is no distance to measure by. The one rule the outcome line and the stop/target history share.
 */
export function rHundredthsOf(moveScaled: number, stopDistanceScaled: number): number | null {
  return stopDistanceScaled === 0 ? null : ratio(moveScaled, HUNDREDTHS, stopDistanceScaled)
}

/**
 * **Derived on every read, from the card as it stands** (D-476). He may correct the entry or the stop when set
 * afterwards; the levels stay what the market did, and these follow his correction.
 *
 * Null when the card holds no reading, or no entry or direction to measure it from.
 */
export function tradeExcursion(trade: ExcursionTrade): TradeExcursion | null {
  const { direction, entry_price_scaled: entry, stop_price_scaled: stop } = trade
  if (trade.mfe_price_scaled === null || trade.mae_price_scaled === null || trade.avg_exit_price_scaled === null) return null
  if (direction === null || entry === null) return null

  const inHisFavour = (levelScaled: number): number => (direction === 'LONG' ? levelScaled - entry : entry - levelScaled)
  const mfeMoveScaled = inHisFavour(trade.mfe_price_scaled)
  const maeMoveScaled = inHisFavour(trade.mae_price_scaled)
  const stopDistanceScaled = stop === null ? 0 : Math.abs(entry - stop)
  const inR = (moveScaled: number): number | null => rHundredthsOf(moveScaled, stopDistanceScaled)

  return {
    mfe_move_scaled: mfeMoveScaled,
    mae_move_scaled: maeMoveScaled,
    mfe_r_hundredths: inR(mfeMoveScaled),
    mae_r_hundredths: inR(maeMoveScaled),
    exit_efficiency_bp: mfeMoveScaled > 0 ? ratio(inHisFavour(trade.avg_exit_price_scaled), BASIS_POINTS, mfeMoveScaled) : null,
  }
}
