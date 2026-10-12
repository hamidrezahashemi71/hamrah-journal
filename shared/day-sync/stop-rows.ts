import { brokerStampIso } from '../broker-clock.ts'
import type { Measurement } from '../clock-history.ts'
import type { Card } from '../schemas/card.ts'
import type { Deal, OpeningOrder } from '../schemas/deal.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { placeLogModifies } from '../stops/log-stops.ts'
import { recorderSources } from '../stops/recorder-file.ts'
import { secondsWithoutStop, stopsFor, type PositionStops, type StopSources } from '../stops/stop-evidence.ts'
import { logModifies } from '../stops/terminal-log.ts'
import type { StopFillColumn, StopRow } from './proposal.ts'
import { definitionFor } from '../instrument-definition.ts'
import type { StopReads } from './sync-input.ts'

/**
 * **A `#trade`'s stops, as the day sync writes them** (day 23C-2, Addendum A, D-375). Pure.
 *
 * `shared/stops/` decides what each file's line means (23C-1). This turns its answer into columns:
 * - on a **new** `#trade` row, beside the fill's own;
 * - on a `#trade` **already in the journal** (the 10-06 and 10-08 cards), as a stop row that fills **blank columns
 *   only**. A value he typed is never replaced: it is listed in `keeps` and left.
 *
 * "Stop when set" goes into `stop_price_scaled`, the column risk and R:R read, with its source and its time. "Seen at
 * startup" and "at close" go into their own columns, which nothing computes risk from.
 */

/** The opening order only: what answers when the recorder was not read. A stop it did not carry stays absent. */
const NOTHING_READ: StopSources = { recorder: [], recorderGapDays: [], log: [], logDays: [] }

/**
 * The sources, from what the connector handed over. **Null when the recorder was not read**: an unread recorder is not
 * an empty one, and with the log alone the log would become a live source (D-373). The log counts for the tab's day
 * only when its file was read; it is placed on the broker's clock by the same history as the deals.
 */
export function stopSourcesOf(reads: StopReads | null, history: readonly [Measurement, ...Measurement[]], login: number): StopSources | null {
  if (reads === null) return null
  const recorder = recorderSources(reads.recorder)
  const log = reads.log === null ? [] : placeLogModifies(reads.log.day.replaceAll('-', ''), logModifies(reads.log.lines, login), reads.localOffsetMinutes, history)
  return { recorder: recorder.events, recorderGapDays: recorder.gapDays, log, logDays: reads.log === null ? [] : [reads.log.day] }
}

/** The three stops of the position an opening deal opened. The order counts as read only when the read holds it (D-374). */
export function stopsOfDeal(
  deal: Deal,
  order: OpeningOrder | undefined,
  scale: number,
  entryDay: string,
  login: number,
  sources: StopSources | null,
): PositionStops {
  return stopsFor(
    {
      account: login, position: deal.position_id, scale, entry_broker_time_unix: deal.broker_time_unix, entry_local_day: entryDay,
      order: order === undefined ? { read: false } : { read: true, stop_scaled: order.stop_scaled, target_scaled: order.target_scaled },
    },
    sources ?? NOTHING_READ,
  )
}

export type StopColumns = Pick<Card, StopFillColumn>

/**
 * **The columns the stops would write.** "When set" is dropped whole when its stop is not on the losing side of the
 * entry: it could not be a stop, and `assertStopOnLosingSide` would refuse the whole write. The row says so instead.
 */
export function stopColumnsOf(
  stops: PositionStops,
  position: Pick<Card, 'direction' | 'entry_price_scaled'>,
): { readonly columns: StopColumns; readonly dropped: boolean } {
  const { whenSet } = stops
  const dropped = whenSet !== null && !onLosingSide(whenSet.stop_scaled, position)
  const kept = dropped ? null : whenSet
  return {
    dropped,
    columns: {
      stop_price_scaled: kept?.stop_scaled ?? null,
      target_price_scaled: kept?.target_scaled ?? null,
      stop_source: kept?.source ?? null,
      stop_set_broker_time: kept === null ? null : brokerStampIso(kept.broker_time_unix),
      startup_stop_scaled: stops.startup?.stop_scaled ?? null,
      startup_target_scaled: stops.startup?.target_scaled ?? null,
      close_stop_scaled: stops.atClose?.stop_scaled ?? null,
      close_target_scaled: stops.atClose?.target_scaled ?? null,
    },
  }
}

/**
 * **Only the columns the stops have a value for**, over a new row's fill: a stop the order carried stays the fill's own
 * when nothing else answers, and an absent value is left out rather than written as a null over it.
 */
export function presentOf(columns: StopColumns): Partial<StopColumns> {
  return Object.fromEntries(Object.entries(columns).filter(([, value]) => value !== null))
}

/** One opening deal of this read, and the live `#trade` in the journal that holds its ticket. */
export interface HeldDeal {
  readonly deal: Deal
  readonly card: Card
}

/** The shown-only columns: filled one by one, each only where his card holds nothing. */
const SHOWN_ONLY = ['startup_stop_scaled', 'startup_target_scaled', 'close_stop_scaled', 'close_target_scaled'] as const

/**
 * **A stop row for each card already written whose blanks the stops can fill** — none for a card with nothing to take,
 * so a second sync proposes nothing. Blank-only, column by column:
 * - the stop travels with its source and its time, and only into a card holding **neither** a stop nor a source;
 * - a stop or a target he typed that differs is kept, and named in `keeps`;
 * - "seen at startup" and "at close" fill only where empty.
 */
export function stopRows(input: {
  readonly held: readonly HeldDeal[]
  readonly openingOrders: ReadonlyMap<number, OpeningOrder>
  readonly instruments: readonly Instrument[]
  readonly sources: StopSources | null
  readonly login: number
  /** This read could not measure the broker's clock and placed by a stored measurement (D-380). */
  readonly storedClock: boolean
}): StopRow[] {
  if (input.sources === null) return [] // nothing was read beyond the deals: the cards' order stops are already theirs
  return input.held.flatMap(({ deal, card }): StopRow[] => {
    const scale = definitionFor(input.instruments, card.symbol)?.price_scale
    if (scale === undefined) return []
    const stops = stopsOfDeal(deal, input.openingOrders.get(deal.order), scale, card.day, input.login, input.sources)
    const { columns, dropped } = stopColumnsOf(stops, card)
    const fills: Partial<Record<StopFillColumn, string | number>> = {}
    const keeps: { column: 'stop_price_scaled' | 'target_price_scaled'; typed: number }[] = []

    if (columns.stop_price_scaled !== null && card.stop_source === null) {
      if (card.stop_price_scaled === null) {
        Object.assign(fills, { stop_price_scaled: columns.stop_price_scaled, stop_source: columns.stop_source, stop_set_broker_time: columns.stop_set_broker_time })
      } else if (card.stop_price_scaled !== columns.stop_price_scaled) {
        keeps.push({ column: 'stop_price_scaled', typed: card.stop_price_scaled })
      }
    }
    if (columns.target_price_scaled !== null) {
      if (card.target_price_scaled === null) fills.target_price_scaled = columns.target_price_scaled
      else if (card.target_price_scaled !== columns.target_price_scaled) keeps.push({ column: 'target_price_scaled', typed: card.target_price_scaled })
    }
    for (const column of SHOWN_ONLY) {
      const value = columns[column]
      if (value !== null && card[column] === null) fills[column] = value
    }
    if (Object.keys(fills).length === 0) return []
    return [{
      ticket: deal.ticket, symbol: card.symbol ?? deal.symbol, scale, fills, keeps,
      card: { card_id: card.id, occurred_at: card.occurred_at, updated_at: card.updated_at },
      seconds_without_stop: fills.stop_source === undefined ? null : secondsWithoutStop(stops.whenSet, deal.broker_time_unix),
      // Only a time an offset placed can be "assumed": the log's. The order's and the recorder's are the broker's own
      // stamps, and a row filling only the shown-only stops carries no time at all (owner's ruling, 2026-10-10).
      clock_assumed: fills.stop_source === 'TERMINAL_LOG' && (input.storedClock || stops.whenSet?.clock_assumed === true),
      dropped,
    }]
  })
}

/** A long's stop is below its entry and a short's above (`assertStopOnLosingSide`); unknown sides are not judged here. */
function onLosingSide(stop: number, position: Pick<Card, 'direction' | 'entry_price_scaled'>): boolean {
  if (position.direction === null || position.entry_price_scaled === null) return true
  return position.direction === 'LONG' ? stop < position.entry_price_scaled : stop > position.entry_price_scaled
}
