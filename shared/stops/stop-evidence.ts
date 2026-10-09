import { brokerStampIso } from '../broker-clock.ts'
import { offsetFor, type Measurement } from '../clock-history.ts'
import { decimalProblem, parseDecimalToScaled } from '../price.ts'
import type { RecorderEvent } from './recorder-file.ts'
import type { LogModify } from './terminal-log.ts'

/**
 * **A position's three stops, each from its own source and never mistaken for another** (HAMRAH_DAY_SYNC_SPEC
 * Addendum A; day 23C, D-371). Pure: the files are read by the connector, the clock history by the repository.
 *
 * - **When set**: what risk and R:R are computed from. The sources, in order:
 *   1. **the opening order**, when it carried the stop (D-299). This is zero minutes without a stop, and the recorder
 *      never sees it, because no `POSITION` line follows.
 *   2. **the recorder**: its first `POSITION` line with a stop.
 *   3. **this terminal's log**: only for a position opened before the recorder's first live line, and only when that
 *      stop was set from `0.00` (D-320).
 * - **Seen at startup**: the `STARTUP` line. It is never "when set", because the EA did not see the stop being set.
 * - **At close**: `DEAL_SL`/`DEAL_TP` of the last closing deal. It is shown, never used for risk: a stop moved to
 *   break-even would otherwise be a trade that risked nothing.
 *
 * Whatever cannot be read is **absent** (`null`), never zero. A stop of `0.00` means "none set", and is null inside a
 * pair that was read.
 */

export type StopSource = 'ORDER' | 'RECORDER' | 'TERMINAL_LOG'

/** A stop and a target as one source saw them; null where MetaTrader said none was set. */
export interface StopPair {
  readonly stop_scaled: number | null
  readonly target_scaled: number | null
}

export interface WhenSet {
  readonly source: StopSource
  readonly stop_scaled: number
  readonly target_scaled: number | null
  /** On the broker's clock, whole seconds. From the log, his local time placed by the offset of its date (D-348). */
  readonly broker_time_unix: number
  /** The log's time was placed with an offset no measurement vouches for (D-352's "clock assumed"). */
  readonly clock_assumed: boolean
}

export interface PositionStops {
  readonly whenSet: WhenSet | null
  readonly startup: StopPair | null
  readonly atClose: StopPair | null
}

/** A log modify placed on the broker's clock (`placeLogModifies`). */
export interface PlacedLogModify extends LogModify {
  /** The log file's own date, `YYYY-MM-DD`: his local day. */
  readonly local_day: string
  readonly broker_time_unix: number
  readonly clock_assumed: boolean
}

export interface PositionFacts {
  readonly account: number
  readonly position: number
  /** The instrument's price scale: 100 for a price quoted to two decimals. */
  readonly scale: number
  /** The opening deal's broker stamp. */
  readonly entry_broker_time_unix: number
  /** His local day of the entry, `YYYY-MM-DD`: the day the log's coverage must start from. */
  readonly entry_local_day: string
  /**
   * What the opening order carried (D-299). **Not read is not "carried none"**: a stop on the order produces no
   * `POSITION` line (D-314), so without the order every recorder line may be a move, and nothing is "when set"
   * (`data-integrity-reviewer`, 23C-1, SEVERE).
   */
  readonly order: OrderStops
}

export type OrderStops = { readonly read: false } | ({ readonly read: true } & StopPair)

export interface StopSources {
  /** Every event of the account's files, in file order. */
  readonly recorder: readonly RecorderEvent[]
  /** Broker days (`YYYY-MM-DD`) whose file lost a line or could not be read (`recorderSources`). */
  readonly recorderGapDays: readonly string[]
  readonly log: readonly PlacedLogModify[]
  /**
   * The local days, `YYYY-MM-DD`, whose log was **read** (present and decodable). A day missing here is a gap. A log
   * stop counts only when every day from the entry to it was read, so an unread day can never pass silently
   * (`data-integrity-reviewer`, 23C-1 re-check).
   */
  readonly logDays: readonly string[]
}

export function stopsFor(facts: PositionFacts, sources: StopSources): PositionStops {
  const mine = sources.recorder
    .filter((event) => event.account === facts.account && event.position === facts.position)
    .sort((a, b) => a.broker_time_msc - b.broker_time_msc)
  const startupLine = mine.find((event) => event.type === 'STARTUP')
  return {
    whenSet: !facts.order.read ? null : orderWhenSet(facts.order, facts) ?? recorderWhenSet(facts, mine, sources) ?? logWhenSet(facts, sources),
    startup: startupLine === undefined ? null : pairOf(startupLine, facts.scale),
    atClose: atClose(facts, mine, sources.recorderGapDays),
  }
}

/** The earliest line the recorder wrote while running, in broker seconds; null when it has written none yet. */
export function recorderLiveSince(events: readonly RecorderEvent[], account: number): number | null {
  // An EXIT line can be a backfill carrying a deal's historical time, so only POSITION and STARTUP mark it running.
  const live = events.filter((event) => event.account === account && event.type !== 'EXIT')
  return live.length === 0 ? null : Math.floor(Math.min(...live.map((event) => event.broker_time_msc)) / 1000)
}

/** Seconds from the entry to the stop; zero when the opening order carried it; null when unknown. Never stored. */
export function secondsWithoutStop(whenSet: Pick<WhenSet, 'source' | 'broker_time_unix'> | null, entryBrokerTimeUnix: number): number | null {
  if (whenSet === null) return null
  if (whenSet.source === 'ORDER') return 0
  const seconds = whenSet.broker_time_unix - entryBrokerTimeUnix
  return Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : null // a stop before its own entry is a misread, not a fast hand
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

function orderWhenSet(order: StopPair, facts: PositionFacts): WhenSet | null {
  if (order.stop_scaled === null) return null
  return {
    source: 'ORDER', stop_scaled: order.stop_scaled, target_scaled: order.target_scaled,
    broker_time_unix: facts.entry_broker_time_unix, clock_assumed: false,
  }
}

/**
 * The recorder's first stop. It counts only when the recorder saw the whole stretch from the entry to that line:
 * - no file in that stretch lost a line (`recorderGapDays`), which may have been the one that set it;
 * - see `firstSet` for the per-line rules.
 */
function recorderWhenSet(facts: PositionFacts, mine: readonly RecorderEvent[], sources: StopSources): WhenSet | null {
  const stop = firstSet(mine, facts.scale, 'sl')
  if (stop === null) return null
  const [entryDay = '', stopDay = ''] = [facts.entry_broker_time_unix * 1000, stop.event.broker_time_msc].map(brokerDayOf)
  if (sources.recorderGapDays.some((day) => day >= entryDay && day <= stopDay)) return null
  const target = firstSet(mine, facts.scale, 'tp')
  return {
    source: 'RECORDER', stop_scaled: stop.value, target_scaled: target?.value ?? null,
    broker_time_unix: Math.floor(stop.event.broker_time_msc / 1000), clock_assumed: false,
  }
}

/**
 * The first `POSITION` line where the field is set, or null if:
 * - a `STARTUP` line comes before it. The EA was off for part of the position's life, and a `STARTUP` with no stop
 *   does not prove none was set and removed meanwhile (`data-integrity-reviewer`, 23C-1). A pre-recorder position
 *   then falls to the log.
 * - a line before it cannot be read at this scale, so it may be the one that set it.
 */
function firstSet(mine: readonly RecorderEvent[], scale: number, field: 'sl' | 'tp'): { event: RecorderEvent; value: number } | null {
  for (const event of mine) {
    if (event.type === 'EXIT') continue
    const value = scaledOf(event[field], scale)
    if (value === 'unreadable') return null
    if (event.type === 'STARTUP') return null
    if (event.type === 'POSITION' && value !== null) return { event, value }
  }
  return null
}

function logWhenSet(facts: PositionFacts, sources: StopSources): WhenSet | null {
  const since = recorderLiveSince(sources.recorder, facts.account)
  if (since !== null && facts.entry_broker_time_unix >= since) return null // the log is never a second live source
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

/** The last closing deal's pair, unless a file from the entry's day on lost a line: it may have been a later exit. */
function atClose(facts: PositionFacts, mine: readonly RecorderEvent[], gapDays: readonly string[]): StopPair | null {
  const entryDay = brokerDayOf(facts.entry_broker_time_unix * 1000)
  if (gapDays.some((day) => day >= entryDay)) return null
  const exits = mine.filter((event) => event.type === 'EXIT') // already in time order
  const last = exits.at(-1)
  return last === undefined ? null : pairOf(last, facts.scale)
}

function pairOf(event: RecorderEvent, scale: number): StopPair | null {
  const stop = scaledOf(event.sl, scale)
  const target = scaledOf(event.tp, scale)
  if (stop === 'unreadable' || target === 'unreadable') return null
  return { stop_scaled: stop, target_scaled: target }
}

/**
 * A decimal string at the instrument's scale, exactly. `0` means none set, and anything finer than the scale is
 * unreadable. Trailing zeros are not finer: the EA writes 8 decimals when it cannot read a symbol's digits (D-314).
 */
function scaledOf(text: string, scale: number): number | null | 'unreadable' {
  const exact = text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text
  if (decimalProblem(exact, scale) !== null) return 'unreadable'
  const value = parseDecimalToScaled(exact, scale, 'stop')
  return value === 0 ? null : value
}

/** The broker's calendar day of a broker stamp in milliseconds: the digits `brokerStampIso` writes. */
function brokerDayOf(brokerTimeMsc: number): string {
  return brokerStampIso(Math.floor(brokerTimeMsc / 1000)).slice(0, 10)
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
