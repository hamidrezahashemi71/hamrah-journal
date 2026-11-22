import { SIGNAL1_PYRAMID } from '../../shared/edge-health/params.ts'
import { shadowOutcomes, type WithheldReason } from '../../shared/edge-health/shadow.ts'
import type { InstrumentSpec } from '../../shared/risk.ts'
import type { SignalShadowOutcome } from '../../shared/schemas/edge-health.ts'
import type { OhlcBar } from '../../shared/sp2l/bars.ts'
import type { Db } from '../db/connection.ts'
import { shadowOutcomeSignalsOf } from '../repository/signal-shadow-outcomes.ts'
import { listSignalsOfDays } from '../repository/signals.ts'

/**
 * **The window's shadow signals, each with what the system would have done** (SIG-C-SHADOW item 1, D-951). Reads; writes
 * nothing — the weekly pass writes the rows in its one transaction.
 *
 * Every signal of the series in the window's days, at the instrument's scale, is judged with its whole day
 * (`shadowOutcomes`: a day's later day rules hang on its earlier signals), and only the signals without a row yet are
 * returned. A day the read bars cannot finish — a walk they end inside, a signal whose bar is missing — gives nothing and
 * is tried again next week, while it is in the window: never a guessed row.
 */
export interface ShadowRowsInput {
  readonly db: Db
  readonly accountId: string
  readonly symbol: string
  readonly instrument: InstrumentSpec
  readonly bars: readonly OhlcBar[]
  readonly from: string
  readonly to: string
  readonly at: string
}

export interface ShadowRows {
  /** The new rows, one list per broker day — the pass keeps a day whole or not at all. */
  readonly days: readonly (readonly SignalShadowOutcome[])[]
  /** Signals of the window at another price scale than the instrument's: never walked, and said by the pass. */
  readonly misScaled: number
  /**
   * The rule's own `withheld` for the signals without a row (`shadowOutcomes`, unchanged) — what the daily outcomes pass
   * says on the day's list (SIG-HIST-1, D-1073); the weekly pass does not read it.
   */
  readonly withheld: readonly { readonly signal_id: string; readonly reason: WithheldReason }[]
}

export function shadowRowsOf({ db, accountId, symbol, instrument, bars, from, to, at }: ShadowRowsInput): ShadowRows {
  const done = shadowOutcomeSignalsOf(db, accountId)
  const all = listSignalsOfDays(db, accountId, symbol, from, to)
  const signals = all.filter((signal) => signal.price_scale === instrument.price_scale)
  const misScaled = all.length - signals.length
  if (signals.every((signal) => done.has(signal.id))) return { days: [], misScaled, withheld: [] }
  const dayOf = new Map(signals.map((signal) => [signal.id, signal.broker_day]))
  const days = new Map<string, SignalShadowOutcome[]>()
  const run = shadowOutcomes({ bars, instrument }, signals)
  for (const result of run.results) {
    if (done.has(result.signal_id)) continue
    const day = dayOf.get(result.signal_id) ?? ''
    days.set(day, [...(days.get(day) ?? []), {
      signal_id: result.signal_id, account_id: accountId, price_scale: instrument.price_scale, day_rule: result.day_rule, bt_outcome: result.outcome,
      bt_fill_time: result.fill_time, bt_fill_scaled: result.fill_scaled, bt_exit_time: result.exit_time, bt_exit_scaled: result.exit_scaled,
      bt_leg2_time: result.leg2_time, lots_hundredths: result.lots_hundredths, lots2_hundredths: result.lots2_hundredths,
      bt_net_minor: result.net_minor, bt_r_hundredths: result.r_hundredths, start_balance_minor: SIGNAL1_PYRAMID.startBalanceMinor, computed_at: at,
    }])
  }
  return { days: [...days.values()], misScaled, withheld: run.withheld.filter((one) => !done.has(one.signal_id)) }
}
