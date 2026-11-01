import { brokerDayStart, DAY_SECONDS } from '../broker-day.ts'
import type { ExcursionBar } from '../excursion.ts'
import { entryReachedAt, sideOf, touchesOf, type TouchLevels } from '../hypo-outcome.ts'
import type { BreakoutOutcome } from '../schemas/breakout.ts'
import type { Direction } from '../schemas/primitives.ts'
import { M1_SECONDS, M5_SECONDS, m5FromM1, type OhlcBar } from '../sp2l/bars.ts'
import { ceilDiv, floorDiv } from '../sp2l/params.ts'
import { atrScaledOf, atrSumOf } from './figures.ts'
import { BREAKOUT_RULES, type BreakoutRules } from './rules.ts'

/**
 * **What the market did after a #plan was saved — BRK-2's stamp** (the brief; the owner's rulings of 2026-11-01, D-876).
 * Pure, whole numbers only. GREEN-3's walk (`hypo-outcome.ts`, D-877) on the day's M1 minutes, counted in M5 bars:
 *
 * - **Trigger**: the first minute after the save that reaches the entry — its range holds it, or it is found on the other
 *   side of it from where price was when he saved (the close of the last minute ended by the save: the owner's ruling
 *   on `data-integrity-reviewer`'s S2) and was in at its open. None before the broker day's end → NO_TRIGGER.
 * - **The race** (trigger bar + 23, cut at the day's end — R2, R4): the 1.5R mark against the stop, minute by minute. A
 *   minute holding both is the stop (R3, SIM-F4); the minute that held the entry counts its stop, never its mark (the
 *   mark may have come first).
 * - **A failing close**: one of the trigger bar and the next two M5 bars closes beyond the level, against the plan.
 * - **Verdict**: the mark, won before any failing close → FOLLOWED (R5); else a failing close → FAILED, whatever the
 *   stop did; else STOPPED — the stop first, or neither in the window (R1: did not follow through).
 *
 * Only once the day's bars are final (AMENDMENT A, R4) — **MetaTrader has printed a minute at or after the day's end**,
 * never a quiet clock: a quarter hour of silence cannot tell gold's daily break from a sleeping laptop's cache with a
 * hole in it (the owner's ruling on the reviewer's M1). And only with the minute before the save in hand: a read that
 * starts after it is a history cut short, never a verdict.
 */
export interface OutcomePlan {
  readonly direction: Direction | null
  readonly entry_scaled: number | null
  readonly stop_scaled: number | null
  /** The snapshot's level: the plan's entry as first saved (PLAN_ENTRY). */
  readonly level_scaled: number
}

export interface OutcomeInput {
  readonly plan: OutcomePlan
  /** The plan's moment, broker clock, whole seconds. */
  readonly asOf: number
  /** MetaTrader's M1 bars as read through the minute now forming, oldest first. */
  readonly m1: readonly OhlcBar[]
}

export interface OutcomeStamp {
  readonly brk_outcome: BreakoutOutcome
  /** When it was decided, broker clock: the deciding minute, the failing bar's close, or the window's end. */
  readonly decidedAt: number
  /** The hypothetical best move from the entry, in hundredths of R, truncated; null when it never triggered. */
  readonly brk_mfe_r_hundredths: number | null
  /** ATR(14, M5), true range, of the bars closed by `decidedAt`; null with fewer than 14, or under half a tick. */
  readonly brk_atr_at_stamp_scaled: number | null
}

/** `never`: no entry, stop or direction, or a stop not on its side — no R, so nothing is stamped. */
export type OutcomeReading = { readonly state: 'never' } | { readonly state: 'wait' } | { readonly state: 'stamp'; readonly stamp: OutcomeStamp }

interface Levels extends TouchLevels {
  readonly entry: number
  readonly risk: number
  readonly level: number
}

const HUNDREDTHS = 100
const minuteOf = (time: number): number => time - (((time % M1_SECONDS) + M1_SECONDS) % M1_SECONDS)
const bucketOf = (time: number): number => time - (((time % M5_SECONDS) + M5_SECONDS) % M5_SECONDS)
const asExcursion = (bar: OhlcBar): ExcursionBar => ({ time: bar.time, high_scaled: bar.high, low_scaled: bar.low })

function levelsOf(plan: OutcomePlan, rules: BreakoutRules): Levels | null {
  const { direction, entry_scaled: entry, stop_scaled: stop } = plan
  if (direction === null || entry === null || stop === null) return null
  const long = direction === 'LONG'
  if (long ? stop >= entry : stop <= entry) return null
  const risk = Math.abs(entry - stop)
  // (price − entry) ≥ 1.5 × risk in whole ticks: the mark is the first tick at or beyond it.
  const reach = ceilDiv(risk * rules.outcome.followR.num, rules.outcome.followR.den)
  return { long, entry, stop, risk, level: plan.level_scaled, target: long ? entry + reach : entry - reach }
}

export function outcomeOf({ plan, asOf, m1 }: OutcomeInput, rules: BreakoutRules = BREAKOUT_RULES): OutcomeReading {
  const levels = levelsOf(plan, rules)
  if (levels === null) return { state: 'never' }
  const dayEnd = brokerDayStart(asOf) + DAY_SECONDS
  const atSave = m1.filter((bar) => bar.time + M1_SECONDS <= asOf).at(-1)
  if (atSave === undefined || (m1.at(-1)?.time ?? Number.NEGATIVE_INFINITY) < dayEnd) return { state: 'wait' }

  const day = m1.filter((bar) => bar.time >= minuteOf(asOf) + M1_SECONDS && bar.time < dayEnd)
  const stamped = (outcome: BreakoutOutcome, decidedAt: number, mfe: number | null): OutcomeReading => {
    const atrSum = atrSumOf(m5FromM1(m1, decidedAt), rules)
    const atr = atrSum === null ? 0 : atrScaledOf(atrSum, rules)
    return { state: 'stamp', stamp: { brk_outcome: outcome, decidedAt, brk_mfe_r_hundredths: mfe, brk_atr_at_stamp_scaled: atr === 0 ? null : atr } }
  }

  // Where price was when he saved; exactly at the entry says nothing, and the first minute's side is taken (GREEN-3's).
  const started = sideOf({ time: atSave.time, high_scaled: atSave.close, low_scaled: atSave.close }, levels.entry)
  const reached = entryReachedAt(day.map(asExcursion), levels.entry, started === 'at' ? undefined : started)
  if (reached === null) return stamped('NO_TRIGGER', dayEnd, null)
  const triggerBar = bucketOf((day[reached.index] as OhlcBar).time)
  const followEnd = Math.min(triggerBar + rules.outcome.followBars * M5_SECONDS, dayEnd)
  const failEnd = Math.min(triggerBar + rules.outcome.failBars * M5_SECONDS, dayEnd)
  const held = (index: number): boolean => index === reached.index && reached.how === 'held'

  let mark: number | null = null
  let stopIndex: number | null = null
  for (let index = reached.index; index < day.length && (day[index] as OhlcBar).time < followEnd; index += 1) {
    const touched = touchesOf(asExcursion(day[index] as OhlcBar), levels)
    if (touched.stop) { stopIndex = index; break }
    if (touched.target && !held(index) && mark === null) mark = (day[index] as OhlcBar).time
  }
  const stopAt = stopIndex === null ? null : (day[stopIndex] as OhlcBar).time
  const failing = m5FromM1(m1, dayEnd).find((row) => row.time >= triggerBar && row.time < failEnd && (levels.long ? row.close < levels.level : row.close > levels.level))
  const failAt = failing === undefined ? null : failing.time + M5_SECONDS
  const mfe = mfeOf(day, reached.index, reached.how, stopIndex, followEnd, levels)

  if (mark !== null && (failAt === null || mark < failAt)) return stamped('FOLLOWED', mark, mfe)
  if (failAt !== null) return stamped('FAILED', failAt, mfe)
  return stamped('STOPPED', stopAt ?? followEnd, mfe)
}

/**
 * **The hypothetical position's best move, in hundredths of R** — EXIT-PRICE's rule (`excursion.ts`): from the trigger to
 * the stop's minute or the window's end, the entry minute and the exit minute contributing their fills alone (a minute
 * that gapped through the entry was in at its open, and counts whole). Never below 0: the entry itself is a fill.
 * **Truncated**, as BRK-1's figures are — never the real MFE's rounding: a move short of the 1.5R mark never reads 1.50R
 * beside a plan that did not follow through (found on his bars, D-876).
 */
function mfeOf(day: readonly OhlcBar[], from: number, how: 'held' | 'through', stopIndex: number | null, followEnd: number, levels: Levels): number {
  let best = 0
  for (let index = how === 'held' ? from + 1 : from; index < day.length && (day[index] as OhlcBar).time < followEnd; index += 1) {
    if (stopIndex !== null && index >= stopIndex) break // the stop's minute — the entry's own, too — gives its fill alone
    const bar = day[index] as OhlcBar
    best = Math.max(best, levels.long ? bar.high - levels.entry : levels.entry - bar.low)
  }
  return floorDiv(best * HUNDREDTHS, levels.risk)
}
