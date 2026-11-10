import { brokerDayOfUnix, brokerDayStart } from '../broker-day.ts'
import type { InstrumentSpec } from '../risk.ts'
import type { Direction } from '../schemas/primitives.ts'
import { M1_SECONDS, type OhlcBar } from '../sp2l/bars.ts'
import { exact, HUNDREDTHS, roundHalfAway, SIGNAL1_PYRAMID, type Signal1Pyramid } from './params.ts'

/**
 * **One hit, walked as `pyramid_run.py` walks it** (SIG-C, D-886). Pure, whole numbers, by ROW as the reference's `iloc`.
 *
 * - **The fill**: an E1 limit on the `e1WaitBars` bars after the key bar (`range(i+2, i+2+6)`), on the signal's own day —
 *   a bar of another day ends the wait; a bar that reaches E1 fills it; one that CLOSES beyond the stop first cancels it
 *   (the fill is tested first on each bar, as the script tests it).
 * - **The walk**, from the fill bar itself: a bar of another day, or at/after 23:50, ends it at that bar's OPEN (TIME, both
 *   legs); else the stop first (conservative, the script's order): leg 1 at its stop — `STOP`, or `BE` once it sits at E1 —
 *   and leg 2 at E1; then the add at E1 ± 1R when one is allowed (leg 1's stop to E1); then the target, both legs at it.
 *   The add and the target are read on the same bar, so a bar can add and reach the target.
 * - **No bar after the fill ends it**: `unfinished` — the script's `if exit_j is None: continue`, the trade not taken.
 *
 * Prices are bid prices at the instrument's scale (MetaTrader's bars); the levels are the detector's own (`detectSp2l`:
 * the stop rounded outward, the target to the nearest tick — D-853), never re-derived here.
 */

export interface WalkLevels {
  readonly side: Direction
  readonly e1_scaled: number
  readonly sl_scaled: number
  readonly tp_scaled: number
}

export type LegExit = 'TARGET' | 'STOP' | 'BE' | 'TIME'

export interface WalkLeg2 {
  /** The row it was added on. */
  readonly at: number
  readonly entry_scaled: number
  readonly exit_scaled: number
}

export type Walk =
  | { readonly state: 'unfilled' }
  | { readonly state: 'unfinished' }
  | {
    readonly state: 'done'
    readonly fill: number
    /** Leg 1's entry — E1 for the system's limit (`walkHit`); another price only for a research walk (`walkFrom`). */
    readonly entry_scaled: number
    readonly exit: number
    readonly outcome: LegExit
    readonly exit_scaled: number
    readonly leg2: WalkLeg2 | null
  }

/** A walk of one hit — `walkHit`'s shape, which `runEdge` and the shadow outcomes take as a seam (SIG-C-SHADOW, D-951). */
export type HitWalk = (bars: readonly OhlcBar[], signalIndex: number, levels: WalkLevels, mayAdd: boolean, rules?: Signal1Pyramid) => Walk

const minuteOfDay = (time: number): number => (time - brokerDayStart(time)) / M1_SECONDS

/** `mayAdd`: whether leg 2 can be placed at all — the reference adds only when its lots reach 0.01. */
export function walkHit(bars: readonly OhlcBar[], signalIndex: number, levels: WalkLevels, mayAdd: boolean, rules: Signal1Pyramid = SIGNAL1_PYRAMID): Walk {
  const signal = bars[signalIndex]
  if (signal === undefined) return { state: 'unfilled' }
  const day = brokerDayOfUnix(signal.time)
  const long = levels.side === 'LONG'
  const { e1_scaled: e1, sl_scaled: sl } = levels

  let fill: number | null = null
  for (let row = signalIndex + 2; row < Math.min(signalIndex + 2 + rules.e1WaitBars, bars.length); row += 1) {
    const bar = bars[row] as OhlcBar
    if (brokerDayOfUnix(bar.time) !== day) break
    if (long ? bar.low <= e1 : bar.high >= e1) { fill = row; break }
    if (long ? bar.close < sl : bar.close > sl) break
  }
  if (fill === null) return { state: 'unfilled' }
  return walkFrom(bars, fill, fill, levels, mayAdd, rules)
}

/**
 * **The walk after a fill** — `walkHit`'s own loop, from row `from` (the fill bar itself for a limit, which may touch E1
 * and the stop in one bar), leg 1 entered at `levels.e1_scaled` on row `fill`. Exported for the SIG-C-SHADOW research's
 * market-entry sensitivity (D-951), which enters at a bar's close and so walks from the bar after it — never a rule.
 */
export function walkFrom(bars: readonly OhlcBar[], fill: number, from: number, levels: WalkLevels, mayAdd: boolean, rules: Signal1Pyramid = SIGNAL1_PYRAMID): Walk {
  const filled = bars[fill]
  if (filled === undefined) return { state: 'unfilled' }
  const day = brokerDayOfUnix(filled.time)
  const long = levels.side === 'LONG'
  const { e1_scaled: e1, sl_scaled: sl, tp_scaled: tp } = levels
  const add = 2 * e1 - sl // E1 ± 1R: e1 + (e1 − sl) for a LONG and e1 − (sl − e1) for a SHORT are the same sum
  let stop = sl
  let leg2: { at: number; entry_scaled: number } | null = null
  const done = (row: number, outcome: LegExit, exit: number, leg2Exit: number): Walk => ({
    state: 'done', fill, entry_scaled: e1, exit: row, outcome, exit_scaled: exit,
    leg2: leg2 === null ? null : { ...leg2, exit_scaled: leg2Exit },
  })
  for (let row = from; row < bars.length; row += 1) {
    const bar = bars[row] as OhlcBar
    if (brokerDayOfUnix(bar.time) !== day || minuteOfDay(bar.time) >= rules.dayEndMinute) return done(row, 'TIME', bar.open, bar.open)
    if (long ? bar.low <= stop : bar.high >= stop) return done(row, stop === e1 ? 'BE' : 'STOP', stop, e1)
    if (leg2 === null && mayAdd && (long ? bar.high >= add : bar.low <= add)) {
      leg2 = { at: row, entry_scaled: add }
      stop = e1
    }
    if (long ? bar.high >= tp : bar.low <= tp) return done(row, 'TARGET', tp, tp)
  }
  return { state: 'unfinished' }
}

/** A spread in scaled price units as a fraction — a bar's own (`{ num: points, den: 1 }`) or the reference's 0.30. */
export interface Spread {
  readonly num: number
  readonly den: number
}

/** The reference's `P["spread"]` at an instrument's scale: 0.30 of a price unit. */
export const spreadWithoutBars = (instrument: InstrumentSpec, rules: Signal1Pyramid = SIGNAL1_PYRAMID): Spread =>
  ({ num: rules.spreadWithoutBars.num * instrument.price_scale, den: rules.spreadWithoutBars.den })

export interface LegMoney {
  readonly instrument: InstrumentSpec
  readonly side: Direction
  readonly entry_scaled: number
  readonly exit_scaled: number
  readonly lots_hundredths: number
  readonly spread: Spread
}

/**
 * **One leg's net, in minor units** — the script's `pnl(entry, px, lots)`: `(px − entry)·s·lots·contract − spread·lots·
 * contract − commission·lots`. All three over one denominator, `price_scale × 100 × spread.den`, rounded once (half away
 * from zero) — so no part is rounded on its own. The contract is the instrument's `value_per_unit_minor` (C4).
 */
export function legNetMinor({ instrument, side, entry_scaled, exit_scaled, lots_hundredths, spread }: LegMoney, rules: Signal1Pyramid = SIGNAL1_PYRAMID): number {
  const moved = (exit_scaled - entry_scaled) * (side === 'LONG' ? 1 : -1)
  const gross = exact(moved * lots_hundredths * instrument.value_per_unit_minor * spread.den, 'leg gross')
  const spreadCost = exact(spread.num * lots_hundredths * instrument.value_per_unit_minor, 'leg spread')
  const commission = exact(rules.commissionPerLotMinor * lots_hundredths * instrument.price_scale * spread.den, 'leg commission')
  return roundHalfAway(gross - spreadCost - commission, exact(instrument.price_scale * HUNDREDTHS * spread.den, 'leg denominator'))
}
