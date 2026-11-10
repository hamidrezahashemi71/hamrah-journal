import { brokerDayOfUnix } from '../broker-day.ts'
import type { InstrumentSpec } from '../risk.ts'
import type { Direction } from '../schemas/primitives.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { SIGNAL1_PYRAMID, type Signal1Pyramid } from './params.ts'
import { addLots, candidateLots, dayStopped, rOfNet, walkNetMinor } from './sizing.ts'
import { spreadWithoutBars, walkHit, type HitWalk, type LegExit, type Spread } from './walk.ts'

/**
 * **What the system would have done with each shadow signal** (SIG-C-SHADOW item 1, D-951). Pure, whole numbers.
 *
 * Every signal is walked on its own — the declared candidate's walk (`walkHit`: the E1 limit on the 6 rows after the key
 * bar, stop first, leg 2 at +1R with leg 1 to E1, flat at 23:50) at the candidate's own size (the owner's plan-mode ruling
 * Q4 of 2026-11-10): leg 1 at 1 % of a FIXED 10 000.00 opening balance — every day starts there, so no row depends on
 * another day — and edge_health's costs (`legNetMinor`; P's 0.30 when the bars carry no spread). R = net ÷ 1 % of it.
 *
 * Beside the walk, **the day rule SIGNAL-1 §2 applies to it**, in signal order, by the very functions `runEdge` uses
 * (`sizing.ts`): `BUSY` while an earlier taken trade of the day is still open, `CAPPED` once the day has two, `DAY_STOP` at
 * −2 % realised, else `TAKEN` — the limit is placed (its walk may still say UNFILLED; only a filled one counts toward two).
 * The walk of a BUSY, CAPPED or DAY_STOP signal is what it would have done had it been taken.
 *
 * **A day is whole or withheld**: a signal whose bar is not in `bars`, or a walk the bars end inside, withholds every signal
 * of its day — the later signals' day rules hang on it — never a guessed row. A signal whose lots fall below the minimum is
 * withheld alone and taken by nobody, as `runEdge` skips it.
 */

export type DayRule = 'TAKEN' | 'BUSY' | 'CAPPED' | 'DAY_STOP'
export type ShadowOutcome = LegExit | 'UNFILLED'

export interface ShadowSignal {
  readonly id: string
  readonly signal_time: number
  readonly side: Direction
  readonly e1_scaled: number
  readonly sl_scaled: number
  readonly tp_scaled: number
}

export interface ShadowResult {
  readonly signal_id: string
  readonly day_rule: DayRule
  readonly outcome: ShadowOutcome
  readonly fill_time: number | null
  readonly fill_scaled: number | null
  readonly exit_time: number | null
  readonly exit_scaled: number | null
  readonly leg2_time: number | null
  readonly lots_hundredths: number
  readonly lots2_hundredths: number
  readonly net_minor: number
  readonly r_hundredths: number
}

export type WithheldReason = 'NO_BAR' | 'NO_SIZE' | 'UNFINISHED' | 'DAY_INCOMPLETE'

export interface ShadowRun {
  readonly results: readonly ShadowResult[]
  readonly withheld: readonly { readonly signal_id: string; readonly reason: WithheldReason }[]
}

export interface ShadowInput {
  readonly bars: readonly OhlcBar[]
  readonly instrument: InstrumentSpec
  /** The spread at a row, when the bars carry one; else P's 0.30. */
  readonly spreadAt?: (row: number) => Spread
  /** `walkHit`, always — but for the research's market-entry sensitivity (D-951). */
  readonly walk?: HitWalk
}

export function shadowOutcomes(input: ShadowInput, signals: readonly ShadowSignal[], rules: Signal1Pyramid = SIGNAL1_PYRAMID): ShadowRun {
  const rowOf = new Map(input.bars.map((bar, row) => [bar.time, row]))
  const days = new Map<string, ShadowSignal[]>()
  for (const signal of [...signals].sort((a, b) => a.signal_time - b.signal_time)) {
    const day = brokerDayOfUnix(signal.signal_time)
    days.set(day, [...(days.get(day) ?? []), signal])
  }
  const results: ShadowResult[] = []
  const withheld: { signal_id: string; reason: WithheldReason }[] = []
  for (const daySignals of days.values()) {
    const day = shadowDay(input, rowOf, daySignals, rules)
    if (day.ok) {
      results.push(...day.results)
      withheld.push(...day.small.map((signal_id) => ({ signal_id, reason: 'NO_SIZE' as const })))
    } else {
      withheld.push(...daySignals.map((signal) => ({ signal_id: signal.id, reason: signal.id === day.culprit.id ? day.culprit.reason : 'DAY_INCOMPLETE' as const })))
    }
  }
  return { results, withheld }
}

type Day =
  | { readonly ok: true; readonly results: readonly ShadowResult[]; readonly small: readonly string[] }
  | { readonly ok: false; readonly culprit: { readonly id: string; readonly reason: 'NO_BAR' | 'UNFINISHED' } }

function shadowDay({ bars, instrument, spreadAt, walk: walkOf = walkHit }: ShadowInput, rowOf: ReadonlyMap<number, number>, signals: readonly ShadowSignal[], rules: Signal1Pyramid): Day {
  const dayOpen = rules.startBalanceMinor
  const fallback = spreadWithoutBars(instrument, rules)
  const results: ShadowResult[] = []
  const small: string[] = []
  let nextRow = 0
  let taken = 0
  let dayNet = 0
  for (const signal of signals) {
    const row = rowOf.get(signal.signal_time)
    if (row === undefined) return { ok: false, culprit: { id: signal.id, reason: 'NO_BAR' } }
    const lots = candidateLots(dayOpen, Math.abs(signal.e1_scaled - signal.sl_scaled), instrument, rules)
    if (lots < instrument.min_lot) { small.push(signal.id); continue }
    const lots2 = addLots(lots, instrument, rules)
    const walk = walkOf(bars, row, signal, lots2 >= instrument.min_lot, rules)
    // An unfilled limit is final only once its six rows are read — or a later day has begun.
    if (walk.state === 'unfinished' || (walk.state === 'unfilled' && !waitIsOver(bars, row, rules))) return { ok: false, culprit: { id: signal.id, reason: 'UNFINISHED' } }

    const rule: DayRule = row < nextRow ? 'BUSY' : taken >= rules.maxTradesPerDay ? 'CAPPED' : dayStopped(dayNet, dayOpen, rules) ? 'DAY_STOP' : 'TAKEN'
    if (walk.state === 'unfilled') {
      results.push({
        signal_id: signal.id, day_rule: rule, outcome: 'UNFILLED', fill_time: null, fill_scaled: null, exit_time: null, exit_scaled: null,
        leg2_time: null, lots_hundredths: lots, lots2_hundredths: 0, net_minor: 0, r_hundredths: 0,
      })
      continue
    }
    const net = walkNetMinor(walk, { instrument, side: signal.side, lots, lots2, spread: spreadAt?.(walk.fill) ?? fallback }, rules)
    if (rule === 'TAKEN') {
      taken += 1
      dayNet += net
      nextRow = walk.exit + 1
    }
    results.push({
      signal_id: signal.id, day_rule: rule, outcome: walk.outcome,
      fill_time: (bars[walk.fill] as OhlcBar).time, fill_scaled: walk.entry_scaled,
      exit_time: (bars[walk.exit] as OhlcBar).time, exit_scaled: walk.exit_scaled,
      leg2_time: walk.leg2 === null ? null : (bars[walk.leg2.at] as OhlcBar).time,
      lots_hundredths: lots, lots2_hundredths: walk.leg2 === null ? 0 : lots2, net_minor: net, r_hundredths: rOfNet(net, dayOpen, rules),
    })
  }
  return { ok: true, results, small }
}

/** The E1 wait of the hit at `row` is over: all its rows are in the bars, or a bar of a later day follows the signal. */
function waitIsOver(bars: readonly OhlcBar[], row: number, rules: Signal1Pyramid): boolean {
  const signal = bars[row] as OhlcBar
  const last = bars.at(-1) as OhlcBar
  return bars.length >= row + 2 + rules.e1WaitBars || brokerDayOfUnix(last.time) !== brokerDayOfUnix(signal.time)
}
