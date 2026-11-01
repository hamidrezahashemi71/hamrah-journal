import type { DayContextValue } from '../schemas/day-context.ts'
import type { Direction } from '../schemas/primitives.ts'
import { closedOnly, M1_SECONDS, trueRangeSum, type OhlcBar } from './bars.ts'
import { ceilDiv, floorDiv, nearestDiv, SP2L_RULES, type Sp2lRules } from './params.ts'

/**
 * **The SP2L detector — the one implementation** (SIG-A, D-853). Pure. The journal's shadow pass, and later the simulator
 * (SIM-4) and BRK-1, import it; a second copy anywhere is the defect it exists to prevent.
 *
 * It is `sp2l_mini_backtest.py`'s detector, bit for bit (`fixture.test.ts` — the October file's 201 hits): bars are taken
 * by ROW, as the script's `iloc` takes them — `pre`, `sig`, `key` are three consecutive bars whatever minutes they carry,
 * and the 10-bar mean range and the 14-bar ATR are over the rows before — and every test is the script's own inequality
 * in whole numbers (`rng ≥ 1.5 × mean` is `2·10·rng ≥ 3·Σ10`), which on that file agrees with its floats on every bar,
 * the six that sit exactly on a threshold included.
 *
 * Only closed bars are read (R4): a hit needs its key bar, so it exists from the key bar's close — `key_time + 60` —
 * and not a second before.
 *
 * Its two signal-bar tests are exported (`isOutsizedBar`, `hasBodyToward`): BRK-1's SPIKE is exactly them, on M5 rows
 * (the owner's plan-mode ruling of 2026-11-01, D-867) — one implementation, which the October file's 201 hits hold.
 *
 * ## Prices it derives, at the instrument's scale
 * - E1 is a bar's price (the key bar's low for a LONG, its high for a SHORT) — exact.
 * - SL = the pre-signal bar's low − ATR (LONG; high + ATR for a SHORT), where ATR is a fourteenth of a sum: rounded
 *   OUTWARD to the tick, so the stop is never inside the rule's — less than one tick from the reference's float.
 * - TP = E1 ± 2 × the exact risk, rounded to the nearest tick (a half toward E1); `atr_scaled` is the nearest tick,
 *   for reading only — the SL is worked from the exact mean.
 */

export interface Sp2lHit {
  /** The signal bar's opening minute, broker clock — the reference's `signal_t`, and the signal's identity. */
  readonly signal_time: number
  /** The key bar's opening minute: the hit is known from `key_time + 60`, when that bar closes. */
  readonly key_time: number
  readonly side: Direction
  readonly e1_scaled: number
  readonly sl_scaled: number
  readonly tp_scaled: number
  readonly atr_scaled: number
}

const DAY_SECONDS = 24 * 60 * 60
const BOTH: readonly Direction[] = ['LONG', 'SHORT']

/**
 * The sides the context in force allows (SIG-A §2): with-direction only on a trend day; a RANGE day, or a day he has not
 * called, detects both — and the row says which context it was found under.
 */
export function sidesFor(context: DayContextValue | null): readonly Direction[] {
  if (context === 'UP') return ['LONG']
  if (context === 'DOWN') return ['SHORT']
  return BOTH
}

const minuteOfDay = (brokerTime: number): number => Math.floor((((brokerTime % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS) / M1_SECONDS)

/**
 * **SP2L's first signal-bar test**: the bar at `index` has a range of at least `volMult` × the mean range of the
 * `volLookback` rows before it — `2·10·rng ≥ 3·Σ10`. Null when fewer rows precede it.
 */
export function isOutsizedBar(bars: readonly OhlcBar[], index: number, rules: Sp2lRules = SP2L_RULES): boolean | null {
  const bar = bars[index]
  if (bar === undefined || index < rules.volLookback) return null
  let priorRanges = 0
  for (let back = index - rules.volLookback; back < index; back += 1) priorRanges += (bars[back] as OhlcBar).high - (bars[back] as OhlcBar).low
  return (bar.high - bar.low) * rules.volMult.den * rules.volLookback >= rules.volMult.num * priorRanges
}

/** **SP2L's second**: a body of at least `bodyMin` of the bar's range, closing in `side`'s direction — `5·body ≥ 3·rng`. */
export function hasBodyToward(bar: OhlcBar, side: Direction, rules: Sp2lRules = SP2L_RULES): boolean {
  const body = side === 'LONG' ? bar.close - bar.open : bar.open - bar.close
  return body * rules.bodyMin.den >= rules.bodyMin.num * (bar.high - bar.low)
}

/**
 * Every hit among `bars` that has closed by `brokerNow`, in bar order, LONG before SHORT on one bar (the script's
 * `for side in ("LONG", "SHORT")`). A bar with a body closes in one direction, so it gives one hit at most; a bar with
 * no range at all can meet both sides' ratios at zero, and both are returned, as the script finds both — the table keeps
 * one signal per minute, the LONG (`data-integrity-reviewer`, D-859: never seen on gold in session).
 */
export function detectSp2l(bars: readonly OhlcBar[], brokerNow: number, sides: readonly Direction[] = BOTH, rules: Sp2lRules = SP2L_RULES): readonly Sp2lHit[] {
  const closed = closedOnly(bars, brokerNow)
  const hits: Sp2lHit[] = []
  for (let index = rules.volLookback; index < closed.length - 1; index += 1) {
    const sig = closed[index] as OhlcBar
    const minute = minuteOfDay(sig.time)
    if (minute < rules.windowFromMinute || minute > rules.windowToMinute) continue
    const atrSum = trueRangeSum(closed, index, rules.atrBars)
    if (atrSum === null) continue
    if (isOutsizedBar(closed, index, rules) !== true) continue
    const pre = closed[index - 1] as OhlcBar
    const key = closed[index + 1] as OhlcBar
    for (const side of sides) {
      const hit = sideHit(side, pre, sig, key, sig.high - sig.low, atrSum, rules)
      if (hit !== null) hits.push(hit)
    }
  }
  return hits
}

function sideHit(side: Direction, pre: OhlcBar, sig: OhlcBar, key: OhlcBar, range: number, atrSum: number, rules: Sp2lRules): Sp2lHit | null {
  const long = side === 'LONG'
  if (!hasBodyToward(sig, side, rules)) return null
  const gap = long ? key.low - pre.high : pre.low - key.high
  if (gap * rules.gapMin.den < rules.gapMin.num * range) return null

  // Every derived price over one denominator: ATR = atrSum / atrBars, SL = pre ∓ (k.num / k.den) · ATR.
  const den = rules.atrK.den * rules.atrBars
  const offset = rules.atrK.num * atrSum
  const e1 = long ? key.low : key.high
  const slTimesDen = long ? pre.low * den - offset : pre.high * den + offset
  const riskTimesDen = long ? e1 * den - slTimesDen : slTimesDen - e1 * den
  if (riskTimesDen <= 0) return null // the script's `if risk <= 0: continue`
  const tpTimesDen = long ? e1 * den + rules.rewardR * riskTimesDen : e1 * den - rules.rewardR * riskTimesDen
  return {
    signal_time: sig.time,
    key_time: key.time,
    side,
    e1_scaled: e1,
    sl_scaled: long ? floorDiv(slTimesDen, den) : ceilDiv(slTimesDen, den),
    tp_scaled: nearestDiv(tpTimesDen, den, long),
    atr_scaled: nearestDiv(atrSum, rules.atrBars, false),
  }
}
