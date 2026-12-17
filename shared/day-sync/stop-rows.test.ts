import { describe, expect, it } from 'vitest'

import { makeTradeCard } from '../../server/test-support/fixtures.ts'
import type { Measurement } from '../clock-history.ts'
import type { Card } from '../schemas/card.ts'
import type { Deal, OpeningOrder } from '../schemas/deal.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { LOG_20261006, RECORDER_20261006, RECORDER_20261008 } from '../stops/fixtures-53196379.ts'
import { presentOf, stopColumnsOf, stopRows, stopsOfDeal, stopSourcesOf, type HeldDeal } from './stop-rows.ts'
import type { StopReads } from './sync-input.ts'
import { NO_FRAME, NO_READING } from '../../server/test-support/instrument-row.ts'

/**
 * **The stop rows on his own files** (day 23C-2): the recorder's two files and the 10-06 log, copied verbatim in 23C-1,
 * against the `#trade` cards his journal holds for those positions (read off `data/hamrah.db` on 2026-10-09). The
 * figures are the live check's — 23C-1 proved them on `stopsFor`; these prove they reach the columns, blank-only.
 */

const LOGIN = 53_196_379
const TEHRAN = 210
/** His journal's one measurement: 10-09 at +03:00. Both 10-06 and 10-08 are before it, so a log time is "assumed". */
const HISTORY: [Measurement] = [{ broker_day: '2026-10-09', offset_minutes: 180 }]
const GOLD: Instrument = {
  account_id: 'acct-his', ...NO_READING, ...NO_FRAME,
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30', confirmed_login: null, fill_login: null,
  fill_ticket: null, fill_open_price_scaled: null, fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null,
}
const unixOf = (brokerStamp: string): number => Date.parse(`${brokerStamp}Z`) / 1000

const RECORDER = [
  { name: 'events-53196379-20261006.csv', text: RECORDER_20261006 },
  { name: 'events-53196379-20261008.csv', text: RECORDER_20261008 },
]
const reads = (log: StopReads['log'] = null): StopReads => ({ recorder: RECORDER, log, localOffsetMinutes: TEHRAN })
const sourcesOf = (log: StopReads['log'] = null) => stopSourcesOf(reads(log), HISTORY, LOGIN)

/** His opening deal: a market buy whose order number is its position's, as every one of his is. */
const dealOf = (ticket: string, position: number, entry: string, price: number): Deal => ({
  ticket, order: position, position_id: position, symbol: 'XAUUSD', deal_type: 'BUY', entry: 'IN', price_scale: 100,
  price_scaled: price, volume_lots_hundredths: 1, commission_minor: -7, swap_minor: 0, profit_minor: 0, fee_minor: 0,
  broker_time_unix: unixOf(entry),
})
/** The card his journal holds for that deal: no stop, no target — what every synced trade of his has today. */
const cardOf = (deal: Deal, day: string, overrides: Partial<Card> = {}): Card => makeTradeCard('acct', {
  day, mt5_ticket: deal.ticket, entry_price_scaled: deal.price_scaled, stop_price_scaled: null, target_price_scaled: null,
  volume_lots_hundredths: 1, ...overrides,
})
/** Every opening order read, each carrying no stop: he sets it on the chart afterwards (Addendum A). */
const ordersOf = (deals: readonly Deal[]): Map<number, OpeningOrder> =>
  new Map(deals.map((deal) => [deal.order, { order: deal.order, stop_scaled: null, target_scaled: null }]))

const rowsFor = (held: HeldDeal[], log: StopReads['log'] = null, orders = ordersOf(held.map((one) => one.deal)), storedClock = false) =>
  stopRows({ held, openingOrders: orders, instruments: [GOLD], sources: sourcesOf(log), login: LOGIN, storedClock })

const D_386788801 = dealOf('DEAL:342972942', 386_788_801, '2026-10-08T11:45:38', 412_543)
const D_386789618 = dealOf('DEAL:342973726', 386_789_618, '2026-10-08T11:47:13', 412_778)
const D_386812340 = dealOf('DEAL:342994444', 386_812_340, '2026-10-08T12:47:02', 412_105)
const D_385779063 = dealOf('DEAL:342038203', 385_779_063, '2026-10-06T13:31:19', 415_557)

describe('the live check: his four positions, as stop rows on the cards he already has', () => {
  it.each([
    ['386788801', D_386788801, 412_043, '2026-10-08T11:46:02', 24],
    ['386789618: the desktop\'s 4124.78, not the phone\'s 4123.75', D_386789618, 412_478, '2026-10-08T11:49:06', 113],
    ['386812340', D_386812340, 411_605, '2026-10-08T12:47:07', 5],
  ])('%s: "stop when set" from the recorder', (_label, deal, stop, at, seconds) => {
    const [row] = rowsFor([{ deal, card: cardOf(deal, '2026-10-08') }])
    expect(row?.fills).toEqual({
      stop_price_scaled: stop, stop_source: 'RECORDER', stop_set_broker_time: at,
      // The EXIT line's pair: the stop at close, and no target (`0.00`), which is "none" and so not written.
      close_stop_scaled: deal === D_386789618 ? 412_375 : stop,
    })
    expect(row).toMatchObject({ seconds_without_stop: seconds, clock_assumed: false, dropped: false, keeps: [] })
  })

  it('385779063 on 10-06: "from this terminal\'s log", 1 min 40 s, with the clock assumed', () => {
    const [row] = rowsFor([{ deal: D_385779063, card: cardOf(D_385779063, '2026-10-06') }], { day: '2026-10-06', lines: LOG_20261006 })
    expect(row?.fills).toEqual({
      stop_price_scaled: 415_294, target_price_scaled: 415_820, stop_source: 'TERMINAL_LOG', stop_set_broker_time: '2026-10-06T13:32:59',
      close_stop_scaled: 415_294, close_target_scaled: 415_820,
    })
    expect(row).toMatchObject({ seconds_without_stop: 100, clock_assumed: true })
  })

  it('without the 10-06 log, 385779063 takes its stop at close and nothing "when set"', () => {
    const [row] = rowsFor([{ deal: D_385779063, card: cardOf(D_385779063, '2026-10-06') }])
    expect(row?.fills).toEqual({ close_stop_scaled: 415_294, close_target_scaled: 415_820 })
    expect(row?.seconds_without_stop).toBeNull()
  })
})

/**
 * **A weekend read** places by a stored measurement, and every row whose time an offset placed says "clock assumed"
 * (D-380). **A stop row that carries no time does not** (owner's ruling, 2026-10-10, reversing D-381's "kept as ruled"):
 * the label would tell him to check a time the row does not have. Nor does one timed by the broker's own stamp.
 *
 * Red-proof: `clock_assumed: input.storedClock || …` (every row, as it was) turns the first two red.
 */
describe('on a read that placed by a stored measurement', () => {
  const weekend = (held: HeldDeal[], log: StopReads['log'] = null) => rowsFor(held, log, ordersOf(held.map((one) => one.deal)), true)

  it('does not mark a row that fills only the stop at close — it carries no time', () => {
    const [row] = weekend([{ deal: D_385779063, card: cardOf(D_385779063, '2026-10-06') }])
    expect(row?.fills).toEqual({ close_stop_scaled: 415_294, close_target_scaled: 415_820 })
    expect(row?.clock_assumed).toBe(false)
  })

  it('does not mark a "stop when set" from the recorder — its time is the broker’s own stamp, placed by no offset', () => {
    const [row] = weekend([{ deal: D_386812340, card: cardOf(D_386812340, '2026-10-08') }])
    expect(row?.fills.stop_source).toBe('RECORDER')
    expect(row?.clock_assumed).toBe(false)
  })

  it('marks a "stop when set" from the log, even on a date a stored measurement vouches for', () => {
    const vouched: [Measurement] = [{ broker_day: '2026-10-06', offset_minutes: 180 }]
    const held = [{ deal: D_385779063, card: cardOf(D_385779063, '2026-10-06') }]
    const sources = stopSourcesOf(reads({ day: '2026-10-06', lines: LOG_20261006 }), vouched, LOGIN)
    const rowOn = (storedClock: boolean) =>
      stopRows({ held, openingOrders: ordersOf([D_385779063]), instruments: [GOLD], sources, login: LOGIN, storedClock })[0]
    expect(rowOn(false)).toMatchObject({ fills: { stop_source: 'TERMINAL_LOG' }, clock_assumed: false })
    expect(rowOn(true)?.clock_assumed).toBe(true)
  })
})

describe('blank-only: a value on his card is never replaced', () => {
  it('keeps a stop he typed, names it, and still fills what is blank', () => {
    const card = cardOf(D_386788801, '2026-10-08', { stop_price_scaled: 411_900, target_price_scaled: 413_500 })
    const [row] = rowsFor([{ deal: D_386788801, card }])
    expect(row?.fills).toEqual({ close_stop_scaled: 412_043 })
    expect(row?.keeps).toEqual([{ column: 'stop_price_scaled', typed: 411_900 }])
  })

  it('proposes nothing for a card already filled: a second sync writes nothing', () => {
    const card = cardOf(D_386788801, '2026-10-08', {
      stop_price_scaled: 412_043, stop_source: 'RECORDER', stop_set_broker_time: '2026-10-08T11:46:02', close_stop_scaled: 412_043,
    })
    expect(rowsFor([{ deal: D_386788801, card }])).toEqual([])
  })

  it('leaves a stop alone once it has a source, even a different one', () => {
    const card = cardOf(D_386788801, '2026-10-08', { stop_price_scaled: 412_000, stop_source: 'ORDER', stop_set_broker_time: '2026-10-08T11:45:38', close_stop_scaled: 412_043 })
    expect(rowsFor([{ deal: D_386788801, card }])).toEqual([])
  })
})

/**
 * **A recorder folder with no files** (the reviewer's case in D-379, accepted by the owner 2026-10-10): the recorder was
 * read and holds nothing, so it has no first live line and the terminal's log is the source for every day (D-373 by the
 * letter). It is also how an account where expert advisors are forbidden — FeneCup — gets a "stop when set" at all.
 */
describe('a recorder folder that was read and is empty', () => {
  it('leaves the terminal log the source of "stop when set"', () => {
    const empty: StopReads = { recorder: [], log: { day: '2026-10-06', lines: LOG_20261006 }, localOffsetMinutes: TEHRAN }
    const sources = stopSourcesOf(empty, HISTORY, LOGIN)
    expect(sources).toMatchObject({ recorder: [], recorderGapDays: [], logDays: ['2026-10-06'] })
    const held = [{ deal: D_385779063, card: cardOf(D_385779063, '2026-10-06') }]
    const [row] = stopRows({ held, openingOrders: ordersOf([D_385779063]), instruments: [GOLD], sources, login: LOGIN, storedClock: false })
    // No EXIT line either, so nothing "at close": the log's pair alone.
    expect(row?.fills).toEqual({
      stop_price_scaled: 415_294, target_price_scaled: 415_820, stop_source: 'TERMINAL_LOG', stop_set_broker_time: '2026-10-06T13:32:59',
    })
  })
})

describe('what answers nothing', () => {
  it('proposes no stop row when the recorder was not read', () => {
    expect(stopSourcesOf(null, HISTORY, LOGIN)).toBeNull()
    const held = [{ deal: D_386788801, card: cardOf(D_386788801, '2026-10-08') }]
    expect(stopRows({ held, openingOrders: ordersOf([D_386788801]), instruments: [GOLD], sources: null, login: LOGIN, storedClock: false })).toEqual([])
  })

  it('takes nothing "when set" when the opening order was not read (D-374), and still the stop at close', () => {
    const [row] = rowsFor([{ deal: D_386788801, card: cardOf(D_386788801, '2026-10-08') }], null, new Map())
    expect(row?.fills).toEqual({ close_stop_scaled: 412_043 })
  })

  it('drops a "when set" on the winning side of the entry, and says so', () => {
    const card = cardOf(D_386788801, '2026-10-08', { direction: 'SHORT' }) // a short's stop must be above 4125.43
    const [row] = rowsFor([{ deal: D_386788801, card }])
    expect(row?.fills).toEqual({ close_stop_scaled: 412_043 })
    expect(row?.dropped).toBe(true)
  })

  it('skips a card whose instrument the journal does not hold', () => {
    const card = cardOf(D_386788801, '2026-10-08', { symbol: 'US30' })
    expect(rowsFor([{ deal: D_386788801, card }])).toEqual([])
  })
})

describe('a new #trade row', () => {
  it('carries only the stops that have a value — the order\'s alone when nothing else was read', () => {
    const order = { order: D_386788801.order, stop_scaled: 411_000, target_scaled: 414_000 }
    const stops = stopsOfDeal(D_386788801, order, 100, '2026-10-08', LOGIN, null)
    expect(presentOf(stopColumnsOf(stops, { direction: 'LONG', entry_price_scaled: 412_543 }).columns)).toEqual({
      stop_price_scaled: 411_000, target_price_scaled: 414_000, stop_source: 'ORDER', stop_set_broker_time: '2026-10-08T11:45:38',
    })
  })

  it('carries the recorder\'s stop and the pair at close', () => {
    const stops = stopsOfDeal(D_386812340, { order: D_386812340.order, stop_scaled: null, target_scaled: null }, 100, '2026-10-08', LOGIN, sourcesOf())
    expect(presentOf(stopColumnsOf(stops, { direction: 'LONG', entry_price_scaled: 412_105 }).columns)).toEqual({
      stop_price_scaled: 411_605, stop_source: 'RECORDER', stop_set_broker_time: '2026-10-08T12:47:07', close_stop_scaled: 411_605,
    })
  })
})
