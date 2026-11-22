import { brokerDayOfUnix, brokerDayStart } from '../broker-day.ts'
import type { InstrumentSpec } from '../risk.ts'
import { M1_SECONDS, type OhlcBar } from '../sp2l/bars.ts'
import { SIGNAL1_PYRAMID, type Signal1Pyramid } from './params.ts'
import { candidateLots } from './sizing.ts'
import { edgeRunDue } from './window.ts'

/**
 * **The daily outcomes pass's three judgements before and around the rule** (SIG-HIST-1, D-1073). Pure; the clock is a
 * parameter (rule 8). None of them is the rule: what a signal's outcome IS stays `shadowOutcomes`' alone (R1).
 */

/**
 * **When the daily pass may look** — the weekly run's own window, the owner's ruling R4 (never in his session: Saturday from
 * 01:00, all of Sunday, a weekday before 09:30) — and, on every day, not in its first hour: the hour into a day is R4's
 * margin, as the Saturday run's (`saturdayFromMinute`), so the day before is over whatever the host clock's residual.
 */
export function outcomesDue(brokerNow: number, rules: Signal1Pyramid = SIGNAL1_PYRAMID): boolean {
  return edgeRunDue(brokerNow, rules) && brokerNow - brokerDayStart(brokerNow) >= rules.saturdayFromMinute * M1_SECONDS
}

/**
 * **The broker days whose end the bars themselves prove** (R4 by data, not by a clock — D-859's lesson): a bar of the day
 * at or after its end minute (23:50, when the walk is flat), or a bar of a later day after it. A day without either — an
 * early close the next day has not followed yet — is not judged: its open walks could still end on a bar not yet read.
 */
export function provenDays(bars: readonly OhlcBar[], rules: Signal1Pyramid = SIGNAL1_PYRAMID): ReadonlySet<string> {
  const proven = new Set<string>()
  let previous: string | null = null
  for (const bar of bars) {
    const day = brokerDayOfUnix(bar.time)
    if (previous !== null && day > previous) proven.add(previous)
    if (bar.time - brokerDayStart(bar.time) >= rules.dayEndMinute * M1_SECONDS) proven.add(day)
    previous = day
  }
  return proven
}

/** Why the rule can never walk a signal — read from the records alone, so such a signal is never pending, never read for. */
export type Unwalkable = 'NO_INSTRUMENT' | 'OTHER_SCALE' | 'NO_SIZE'

export interface WalkableSignal {
  readonly e1_scaled: number
  readonly sl_scaled: number
  readonly price_scale: number
}

/**
 * - `NO_INSTRUMENT` — the account defines no such symbol: nothing to price it with.
 * - `OTHER_SCALE` — kept at another scale than the instrument's (`shadowRowsOf` never walks it either).
 * - `NO_SIZE` — leg 1's lots at the fixed opening balance fall below the minimum: the rule's own test (`shadowDay`, by
 *   `candidateLots`), so the answer here and the rule's withheld `NO_SIZE` are one computation.
 */
export function unwalkable(signal: WalkableSignal, instrument: InstrumentSpec | null, rules: Signal1Pyramid = SIGNAL1_PYRAMID): Unwalkable | null {
  if (instrument === null) return 'NO_INSTRUMENT'
  if (signal.price_scale !== instrument.price_scale) return 'OTHER_SCALE'
  const lots = candidateLots(rules.startBalanceMinor, Math.abs(signal.e1_scaled - signal.sl_scaled), instrument, rules)
  return lots < instrument.min_lot ? 'NO_SIZE' : null
}
