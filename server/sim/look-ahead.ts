import type { z } from 'zod'

import { BrokerQuoteSchema } from '../../shared/quote.ts'
import { DealsSnapshotSchema, type DealsSnapshot } from '../../shared/schemas/deal.ts'
import { PlayerStateSchema, SIM_PLAYER_DEALS_PATH, SIM_PLAYER_PATH } from '../../shared/sim/player/protocol.ts'
import { BrokerSpecSchema } from '../../shared/schemas/instrument-spec.ts'
import { LiveSnapshotSchema } from '../../shared/schemas/live.ts'
import { TerminalSnapshotSchema } from '../../shared/schemas/terminal.ts'
import { recorderEvents } from '../../shared/stops/recorder-file.ts'
import { BarsSnapshotSchema, OhlcBarsSnapshotSchema } from '../terminal/bars-source.ts'
import { LogAnswerSchema, RecorderAnswerSchema } from '../terminal/stop-files.ts'

/**
 * **SIM's look-ahead guard, checked from outside the replay** (SIM-0, HAMRAH_SIM_SPEC.md §3, D-724).
 *
 * The replay connector is built to serve nothing after the simulated clock; this says whether it did, field by field,
 * reading each answer **with the journal's own schema** for its endpoint — so a body the journal could not read is a
 * contract break here too (it throws), never a pass. Only a 200 is checked (SIM-L8): an error body carries no market.
 */

/** One served item later than the clock: where it was, and its time in broker-clock milliseconds. */
export interface LateItem {
  readonly path: string
  readonly field: string
  readonly at_ms: number
}

interface Stamp {
  readonly field: string
  readonly at_ms: number
}

const SECOND_MS = 1000
const seconds = (field: string, unix: number): Stamp => ({ field, at_ms: unix * SECOND_MS })

/** SIM-L6: no free-text log is served in SIM (SIM-C11), so a present one is late by definition. */
const LOG_PRESENT: Stamp = { field: 'terminal-log present (SIM-C11)', at_ms: Number.POSITIVE_INFINITY }

function parsed<T extends z.ZodType>(schema: T, path: string, body: string): z.infer<T> {
  const result = schema.safeParse(JSON.parse(body))
  if (!result.success) throw new Error(`${path}: the answer does not parse as the journal reads it — ${result.error.message}`)
  return result.data
}

function dealStamps(deals: DealsSnapshot): Stamp[] {
  return [
    ...deals.deals.map((deal) => seconds(`deals[${deal.ticket}].broker_time_unix`, deal.broker_time_unix)),
    ...deals.balance_deals.map((deal) => seconds(`balance_deals[${deal.ticket}].broker_time_unix`, deal.broker_time_unix)),
    ...deals.balance_deal_times.map((unix) => seconds('balance_deal_times[]', unix)),
    ...deals.withheld_times.map((unix) => seconds('withheld_times[]', unix)),
    ...deals.orders.flatMap((order) => [
      seconds(`orders[${order.ticket}].setup_unix`, order.setup_unix),
      ...(order.done_unix === null ? [] : [seconds(`orders[${order.ticket}].done_unix`, order.done_unix)]),
    ]),
    ...deals.clock.samples.map((sample) => seconds(`clock.samples[${sample.symbol}].quote_time`, sample.quote_time)),
    ...(deals.clock.recheck === null ? [] : [seconds('clock.recheck.quote_time', deals.clock.recheck.quote_time)]),
  ]
}

/** Every timed item of one answer (SIM-L1…L7). Exported for the contract test's "parses as the journal reads it". */
export function stampsOf(path: string, body: string): Stamp[] {
  switch (path) {
    case '/bars':
      // The plain read, or the one with each bar's open and close (`ohlc=1`, SIG-A's detector and condition engine).
      return parsed(BarsSnapshotSchema.or(OhlcBarsSnapshotSchema), path, body).bars.map((bar) => seconds(`bars[${String(bar.time)}].time`, bar.time))
    case '/quote':
      return [seconds('quote_time', parsed(BrokerQuoteSchema, path, body).quote_time)]
    case '/live':
      return parsed(LiveSnapshotSchema, path, body).positions
        .map((position) => seconds(`positions[${String(position.ticket)}].opened_broker_time_unix`, position.opened_broker_time_unix))
    case '/deals':
    case SIM_PLAYER_DEALS_PATH: // the mechanical player's deals, in /deals' own shape (SIM-P1)
      return dealStamps(parsed(DealsSnapshotSchema, path, body))
    case SIM_PLAYER_PATH: {
      // Not the connector's contract, but the player's book is market too (SIM-P3): its start and cursor are times.
      const state = parsed(PlayerStateSchema, path, body)
      return [seconds('started', state.started), seconds('cursor', state.cursor)]
    }
    case '/recorder-events':
      return parsed(RecorderAnswerSchema, path, body).files.flatMap((file) => ('text' in file
        ? recorderEvents(file.text).map((event) => ({ field: `${file.name}:${event.type}`, at_ms: event.broker_time_msc }))
        : []))
    case '/terminal-log':
      return parsed(LogAnswerSchema, path, body).state === 'present' ? [LOG_PRESENT] : []
    case '/snapshot':
      parsed(TerminalSnapshotSchema, path, body)
      return [] // SIM-L7: no time to check — stated, not hidden
    case '/symbol':
      parsed(BrokerSpecSchema, path, body)
      return []
    default:
      throw new Error(`${path} is not an endpoint of the connector's contract (HAMRAH_SIM_SPEC.md §2)`)
  }
}

/** Everything one answer served that is later than the clock `clockUnix` (broker-clock seconds). Empty is the contract. */
export function lateItems(answer: { readonly path: string; readonly status: number; readonly body: string }, clockUnix: number): LateItem[] {
  if (answer.status !== 200) return []
  return stampsOf(answer.path, answer.body)
    .filter((stamp) => stamp.at_ms > clockUnix * SECOND_MS)
    .map((stamp) => ({ path: answer.path, ...stamp }))
}
