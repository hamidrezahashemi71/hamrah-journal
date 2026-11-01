import { brokerDayStart, DAY_SECONDS } from './broker-day.ts'
import type { ExcursionBar } from './excursion.ts'
import type { HypoOutcome } from './schemas/missed-facts.ts'
import type { Direction } from './schemas/primitives.ts'

/**
 * **What a missed `#plan` would have done** — GREEN-3 B (JOURNAL_REVIEW §5 G5, D-684). Pure.
 *
 * Read from the broker day's M1 bars — the connector's `copy_rates_range` read of EXIT-PRICE part 2, with its
 * allow-list unchanged (D-474) — from the minute after the plan was written to the end of its broker day.
 *
 * ## The rules (owner's brief 2026-10-21 and his answers of 2026-10-22)
 *
 * - **The entry first.** Nothing counts until a bar reaches the plan's entry — the bar's range holds it, or the price
 *   is found on the other side of it from where it started (a gap through it). Never reached by the day's end is
 *   NEITHER: the plan would not have been filled.
 * - **Then the first touch.** LONG: a high at or above the target, a low at or below the stop; SHORT mirrored.
 * - **Never guessed.** One bar holding both the target and the stop, or holding the entry and either of them, cannot
 *   say which came first: AMBIGUOUS, «نامعلوم». (A bar that gapped through the entry was in at its open, and lies on
 *   one side of the entry, so it can reach one level only — the one it is judged by.)
 * - **Bid bars, as MetaTrader built them, with no spread arithmetic** — EXIT-PRICE's ruling of 2026-10-12. A SHORT's
 *   stop and target are hit on the ask, which no bar holds: its touches can be one spread late or early. Nothing here
 *   guesses a spread to correct that.
 * - **No bars is no verdict, never NEITHER.** NEITHER is said only once the window is closed — the broker day over —
 *   and the bars are in hand. Until then an undecided plan stays unread, for the next read to try again.
 *
 * Prices are scaled integers; nothing here is money, and nothing reads a `_minor` figure.
 */

const SECONDS_PER_MINUTE = 60

const minuteOf = (unix: number): number => unix - (unix % SECONDS_PER_MINUTE)

/** The levels of a plan the reading needs — the card satisfies it. */
export interface HypoPlan {
  readonly direction: Direction | null
  readonly entry_price_scaled: number | null
  readonly stop_price_scaled: number | null
  readonly target_price_scaled: number | null
}

/** Bars to ask for, broker clock, both bounds inclusive — and whether the broker day is over. */
export interface HypoWindow {
  readonly from: number
  readonly to: number
  /** The broker day has ended: the bars in hand are all it will ever have, so NEITHER may be said. */
  readonly closed: boolean
}

/**
 * **The whole minutes after the plan was written, to the last minute of its broker day** — only finished bars: before
 * the day ends, the window stops at the minute before now's. Null when there is no whole minute to read yet (written
 * in the day's last minute, or a minute ago).
 *
 * Both arguments are broker unix — `brokerNowUnix(instant, offset)` of the plan's `occurred_at` and of now.
 */
export function hypoWindow(writtenBrokerUnix: number, nowBrokerUnix: number): HypoWindow | null {
  const from = minuteOf(writtenBrokerUnix) + SECONDS_PER_MINUTE
  const dayEnd = brokerDayStart(writtenBrokerUnix) + DAY_SECONDS
  const closed = nowBrokerUnix >= dayEnd
  const to = closed ? dayEnd - SECONDS_PER_MINUTE : Math.min(dayEnd - SECONDS_PER_MINUTE, minuteOf(nowBrokerUnix) - SECONDS_PER_MINUTE)
  return from > to ? null : { from, to, closed }
}

/** Why there is no verdict. Each leaves the plan unread, for a later read to try again — never NEITHER. */
export type NoHypo =
  | 'no-levels' // no direction, entry, stop or target — or they are not on the sides a plan puts them
  | 'no-bars' // MetaTrader returned no bar for the window
  | 'scale-differs' // the bars are not in the instrument's scale; no price is converted between scales
  | 'bar-outside-window' // a bar from outside what was asked: the bound was misread, so the answer is not trusted
  | 'undecided' // neither level touched yet, and the broker day not over

export type HypoReading =
  | { readonly ok: true; readonly outcome: HypoOutcome; /** the bar that decided it, broker unix */ readonly bar_time: number }
  | { readonly ok: false; readonly reason: NoHypo }

export interface HypoInput {
  readonly plan: HypoPlan
  /** The instrument's scale: what the plan's prices are in, and what the bars must be in too. */
  readonly priceScale: number
  readonly window: HypoWindow
  readonly bars: { readonly price_scale: number; readonly bars: readonly ExcursionBar[] } | null
}

export type Side = 'below' | 'above' | 'at'

export const sideOf = (bar: ExcursionBar, level: number): Side => (bar.high_scaled < level ? 'below' : bar.low_scaled > level ? 'above' : 'at')

/** The bar that first reached the entry: its range `held` it, or it was `through` it — in at its open (a gap). */
export interface EntryReached {
  readonly index: number
  readonly how: 'held' | 'through'
}

/**
 * **The entry first** — the first bar whose range holds the entry, or that is found on the other side of it from where
 * price started (a gap through it). Null when none reaches it. Price starts on the first bar's side unless the caller
 * knows better: BRK-2's outcome stamp walks the same rule from the price at the plan's save (D-877, D-879).
 */
export function entryReachedAt(bars: readonly ExcursionBar[], entry: number, started?: Exclude<Side, 'at'>): EntryReached | null {
  const first = bars[0]
  if (first === undefined) return null
  const startedOn = started ?? sideOf(first, entry)
  for (const [index, bar] of bars.entries()) {
    const side = sideOf(bar, entry)
    if (side === 'at') return { index, how: 'held' }
    if (side !== startedOn) return { index, how: 'through' }
  }
  return null
}

/** The levels a bar after the entry is judged by. */
export interface TouchLevels {
  readonly long: boolean
  readonly target: number
  readonly stop: number
}

/** **The first touch's test** — LONG: a high at or above the target, a low at or below the stop; SHORT mirrored. */
export function touchesOf(bar: ExcursionBar, { long, target, stop }: TouchLevels): { readonly target: boolean; readonly stop: boolean } {
  return {
    target: long ? bar.high_scaled >= target : bar.low_scaled <= target,
    stop: long ? bar.low_scaled <= stop : bar.high_scaled >= stop,
  }
}

/** Levels on the sides a plan puts them: LONG stop < entry < target, SHORT mirrored. */
function levelsOf(plan: HypoPlan): { long: boolean; entry: number; stop: number; target: number } | null {
  const { direction, entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target } = plan
  if (direction === null || entry === null || stop === null || target === null) return null
  const long = direction === 'LONG'
  const ordered = long ? stop < entry && entry < target : target < entry && entry < stop
  return ordered ? { long, entry, stop, target } : null
}

/** **The verdict, or why not.** */
export function hypoOutcomeOf(input: HypoInput): HypoReading {
  const levels = levelsOf(input.plan)
  if (levels === null) return { ok: false, reason: 'no-levels' }
  const read = input.bars
  if (read === null || read.bars.length === 0) return { ok: false, reason: 'no-bars' }
  if (read.price_scale !== input.priceScale) return { ok: false, reason: 'scale-differs' }
  const { from, to, closed } = input.window
  if (read.bars.some((bar) => bar.time < from || bar.time > to)) return { ok: false, reason: 'bar-outside-window' }

  const bars = [...read.bars].sort((one, other) => one.time - other.time)
  const reached = entryReachedAt(bars, levels.entry)
  for (const [index, bar] of bars.entries()) {
    if (reached === null || index < reached.index) continue
    const touched = touchesOf(bar, levels)
    if (index === reached.index && reached.how === 'held') {
      // The entry and a level in one bar: which came first is not in the bar.
      if (touched.target || touched.stop) return { ok: true, outcome: 'AMBIGUOUS', bar_time: bar.time }
      continue
    }
    // Through the entry between two bars: in at this bar's open, so it is judged whole.
    if (touched.target && touched.stop) return { ok: true, outcome: 'AMBIGUOUS', bar_time: bar.time }
    if (touched.target) return { ok: true, outcome: 'TARGET', bar_time: bar.time }
    if (touched.stop) return { ok: true, outcome: 'STOP', bar_time: bar.time }
  }
  return closed ? { ok: true, outcome: 'NEITHER', bar_time: to } : { ok: false, reason: 'undecided' }
}
