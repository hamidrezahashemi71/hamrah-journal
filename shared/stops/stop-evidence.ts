import type { z } from 'zod'

import type { Card } from '../schemas/card.ts'
import type { StopSourceSchema } from '../schemas/primitives.ts'
import { logWhenSet, type PlacedLogModify } from './log-stops.ts'
import type { RecorderEvent } from './recorder-file.ts'
import { brokerDayOf, pairOf, scaledOf } from './stop-values.ts'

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

/** The card's `stop_source` (0017): one list, so the engine and the column cannot name a source differently. */
export type StopSource = z.infer<typeof StopSourceSchema>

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
    whenSet: !facts.order.read ? null : orderWhenSet(facts.order, facts) ?? recorderWhenSet(facts, mine, sources) ?? logWhenSet(facts, sources, recorderLiveSince(sources.recorder, facts.account)),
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
 * **A card's seconds without a stop — the card's own comparison** (`stopLines`' «N s», D-375), in one place so the
 * export's `r_basis` (PLAYS-1C, D-1001) can never read it otherwise. Null when MetaTrader did not see the stop set, or
 * the fill carries no broker stamp. Both stamps are the broker's clock with no offset, read the same way, so their
 * difference is that clock's own.
 */
export function cardSecondsWithoutStop(card: Pick<Card, 'stop_source' | 'stop_set_broker_time' | 'mt5_broker_time'>): number | null {
  if (card.stop_source === null || card.stop_set_broker_time === null || card.mt5_broker_time === null) return null
  return secondsWithoutStop({ source: card.stop_source, broker_time_unix: brokerStampUnix(card.stop_set_broker_time) }, brokerStampUnix(card.mt5_broker_time))
}

const brokerStampUnix = (stamp: string): number => Date.parse(`${stamp}Z`) / 1000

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

/** The last closing deal's pair, unless a file from the entry's day on lost a line: it may have been a later exit. */
function atClose(facts: PositionFacts, mine: readonly RecorderEvent[], gapDays: readonly string[]): StopPair | null {
  const entryDay = brokerDayOf(facts.entry_broker_time_unix * 1000)
  if (gapDays.some((day) => day >= entryDay)) return null
  const exits = mine.filter((event) => event.type === 'EXIT') // already in time order
  const last = exits.at(-1)
  return last === undefined ? null : pairOf(last, facts.scale)
}
