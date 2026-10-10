import { brokerStampIso } from '../broker-clock.ts'
import { offsetFor, type Measurement } from '../clock-history.ts'
import type { PositionFacts, StopSources, WhenSet } from './stop-evidence.ts'
import { scaledOf } from './stop-values.ts'
import type { LogModify } from './terminal-log.ts'

/**
 * **"Stop when set — from this terminal's log"** (D-320, D-372, D-373): the third source, for positions opened before
 * the recorder's first live line. Split out of `stop-evidence.ts` on 23C-2, when that file reached the ~250-line rule.
 * Pure: the log is read by the connector, and his local offset is the caller's argument.
 */

/** A log modify placed on the broker's clock (`placeLogModifies`). */
export interface PlacedLogModify extends LogModify {
  /** The log file's own date, `YYYY-MM-DD`: his local day. */
  readonly local_day: string
  readonly broker_time_unix: number
  readonly clock_assumed: boolean
}

/**
 * **Places one local day of log modifies on the broker's clock.** The log keeps his wall clock, so the instant is his
 * time less `localOffsetMinutes`. The broker's wall clock is then that instant plus the offset valid on its date,
 * found twice so a stamp near midnight is judged by its own broker date. The caller passes `localOffsetMinutes`, which
 * keeps this pure.
 */
export function placeLogModifies(
  date: string,
  modifies: readonly LogModify[],
  localOffsetMinutes: number,
  history: readonly [Measurement, ...Measurement[]],
): PlacedLogModify[] {
  if (!/^[0-9]{8}$/.test(date)) throw new Error(`expected the log's date as YYYYMMDD, got ${date}`)
  const [year, month, day] = [date.slice(0, 4), date.slice(4, 6), date.slice(6, 8)].map(Number) as [number, number, number]
  return modifies.map((modify) => {
    const [hours, minutes, seconds] = modify.local_time.slice(0, 8).split(':').map(Number) as [number, number, number]
    const instant = Date.UTC(year, month - 1, day, hours, minutes, seconds) / 1000 - localOffsetMinutes * 60
    const guess = offsetFor(instant, history)
    const chosen = offsetFor(instant + guess.offset_minutes * 60, history)
    const localDay = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`
    return { ...modify, local_day: localDay, broker_time_unix: instant + chosen.offset_minutes * 60, clock_assumed: chosen.assumed }
  })
}

/** `recorderLiveSince`: the recorder's first live line in broker seconds, or null when it has written none yet. */
export function logWhenSet(facts: PositionFacts, sources: StopSources, recorderLiveSince: number | null): WhenSet | null {
  if (recorderLiveSince !== null && facts.entry_broker_time_unix >= recorderLiveSince) return null // the log is never a second live source
  const mine = sources.log.filter((modify) => modify.position === facts.position).sort((a, b) => a.broker_time_unix - b.broker_time_unix)
  const stop = fromZero(mine, facts.scale, 'sl')
  if (stop === null || !everyDayRead(facts.entry_local_day, stop.modify.local_day, sources.logDays)) return null
  const target = fromZero(mine, facts.scale, 'tp')
  return {
    source: 'TERMINAL_LOG', stop_scaled: stop.value, target_scaled: target?.value ?? null,
    broker_time_unix: stop.modify.broker_time_unix, clock_assumed: stop.modify.clock_assumed,
  }
}

/**
 * The first confirmed modify that sets the field, if it set it **from zero**. Otherwise the value was set where this
 * terminal's log cannot see, such as the phone, and it stays empty. It is never taken from a later line.
 */
function fromZero(mine: readonly PlacedLogModify[], scale: number, field: 'sl' | 'tp'): { modify: PlacedLogModify; value: number } | null {
  // The FIRST line that touches the field at all must be the one that sets it from zero: a removal before it (X -> 0)
  // proves an earlier stop, set where this log could not see.
  const modify = mine.find((one) => scaledOf(one.before[field], scale) !== null || scaledOf(one.after[field], scale) !== null)
  if (modify === undefined || scaledOf(modify.before[field], scale) !== null) return null
  const value = scaledOf(modify.after[field], scale)
  return typeof value === 'number' ? { modify, value } : null
}

/** Every local day from `from` to `to`, both `YYYY-MM-DD`, is among `read`. */
function everyDayRead(from: string, to: string, read: readonly string[]): boolean {
  const days = new Set(read)
  const last = Date.parse(`${to}T00:00:00Z`)
  for (let at = Date.parse(`${from}T00:00:00Z`); at <= last; at += 86_400_000) {
    if (!days.has(brokerStampIso(at / 1000).slice(0, 10))) return false
  }
  return Number.isFinite(last)
}
