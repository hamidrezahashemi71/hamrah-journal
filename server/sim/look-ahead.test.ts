import { describe, expect, it } from 'vitest'

import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { lateItems, stampsOf } from './look-ahead.ts'

/** SIM-L1…L8 (HAMRAH_SIM_SPEC.md §3): at the clock passes, one second — or one bar — after it is caught. */

const T = 1_791_320_000
const ok = (path: string, value: unknown): { path: string; status: number; body: string } => ({ path, status: 200, body: JSON.stringify(value) })

const bars = (...times: number[]): unknown => ({
  symbol: 'XAUUSD', timeframe: 'M1', price_scale: 100,
  bars: times.map((time) => ({ time, high_scaled: 412_050, low_scaled: 411_980 })),
})

describe('/bars (SIM-L1)', () => {
  const minute = Math.floor(T / 60) * 60

  it('catches a bar one minute after the clock — the brief’s red-proof', () => {
    expect(lateItems(ok('/bars', bars(minute - 60, minute, minute + 60)), T)).toEqual([
      { path: '/bars', field: `bars[${String(minute + 60)}].time`, at_ms: (minute + 60) * 1000 },
    ])
  })

  it('passes the bar forming at the clock, and one opening exactly at it', () => {
    expect(lateItems(ok('/bars', bars(minute - 60, minute)), T)).toEqual([])
    expect(lateItems(ok('/bars', bars(T)), T)).toEqual([])
    expect(lateItems(ok('/bars', bars(T + 1)), T)).toHaveLength(1)
  })
})

describe('one timed field at a time: exactly the clock passes, a second later is caught', () => {
  const quote = (quoteTime: number): unknown => ({
    symbol: 'XAUUSD', price_scale: 100, bid_scaled: 412_000, ask_scaled: 412_020, quote_time: quoteTime, account_login: 1, server: 'S',
  })
  const live = (opened: number): unknown => ({
    account: { number: 1, currency: 'USD', balance_minor: 100, equity_minor: 100 },
    positions: [{
      ticket: 'POSITION:1', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 1, price_scale: 100, entry_scaled: 412_000,
      stop_scaled: null, target_scaled: null, profit_minor: 0, swap_minor: 0, opened_broker_time_unix: opened,
    }],
  })
  const events = (msc: number): unknown => ({
    files: [{ name: 'events-1-20261023.csv', text: `#hamrah-events v1\nv1,POSITION,${String(msc)},1,386788801,0,XAUUSD,4120.43,0.00\n` }],
  })
  const deals = (change: (snapshot: DealsSnapshot, at: number) => DealsSnapshot) => (at: number): unknown => change(DEALS, at)
  const [deal] = DEALS.deals
  const [order] = DEALS.orders
  const [balance] = DEALS.balance_deals
  const [sample] = DEALS.clock.samples
  if (deal === undefined || order === undefined || balance === undefined || sample === undefined) throw new Error('DEALS is not the fixture it was')
  const early = (snapshot: DealsSnapshot): DealsSnapshot => ({ ...snapshot, deals: [], orders: [], balance_deals: [], balance_deal_times: [], clock: { samples: [], recheck: null } })

  const cases: [string, string, (at: number) => unknown][] = [
    ['/quote', 'quote_time (SIM-L2)', quote],
    ['/live', 'opened_broker_time_unix (SIM-L3)', live],
    ['/recorder-events', 'an event line’s broker_time_msc (SIM-L5)', (at) => events(at * 1000)],
    ['/deals', 'a deal (SIM-L4)', deals((snapshot, at) => ({ ...early(snapshot), deals: [{ ...deal, broker_time_unix: at }] }))],
    ['/deals', 'a balance deal', deals((snapshot, at) => ({ ...early(snapshot), balance_deals: [{ ...balance, broker_time_unix: at }] }))],
    ['/deals', 'a balance deal’s stamp', deals((snapshot, at) => ({ ...early(snapshot), balance_deal_times: [at] }))],
    ['/deals', 'a withheld deal’s stamp', deals((snapshot, at) => ({ ...early(snapshot), withheld_times: [at] }))],
    ['/deals', 'an order’s setup', deals((snapshot, at) => ({ ...early(snapshot), orders: [{ ...order, setup_unix: at, done_unix: null }] }))],
    ['/deals', 'an order’s done', deals((snapshot, at) => ({ ...early(snapshot), orders: [{ ...order, setup_unix: T - 60, done_unix: at }] }))],
    ['/deals', 'a clock sample', deals((snapshot, at) => ({ ...early(snapshot), clock: { samples: [{ ...sample, quote_time: at }], recheck: null } }))],
    ['/deals', 'the clock’s re-read', deals((snapshot, at) => ({
      ...early(snapshot), clock: { samples: [{ ...sample, quote_time: T - 5 }], recheck: { ...sample, quote_time: at } },
    }))],
  ]

  it.each(cases)('%s — %s', (path, _what, body) => {
    expect(lateItems(ok(path, body(T)), T)).toEqual([])
    expect(lateItems(ok(path, body(T + 1)), T)).toHaveLength(1)
  })

  it('a recorder line a millisecond after the clock is caught: events keep milliseconds', () => {
    expect(lateItems(ok('/recorder-events', events(T * 1000 + 1)), T)).toHaveLength(1)
  })
})

describe('what the guard does not judge, and what it refuses to judge', () => {
  it('a present terminal log is late by definition in SIM (SIM-L6, SIM-C11); an absent one passes', () => {
    expect(lateItems(ok('/terminal-log', { state: 'present', lines: [] }), T)).toHaveLength(1)
    expect(lateItems(ok('/terminal-log', { state: 'absent' }), T)).toEqual([])
  })

  it('a snapshot carries no time to check (SIM-L7) — but must still be one the journal reads', () => {
    expect(lateItems(ok('/snapshot', SNAPSHOT), T)).toEqual([])
    expect(() => stampsOf('/snapshot', JSON.stringify({ ...SNAPSHOT, extra: 1 }))).toThrow(/does not parse as the journal reads it/)
  })

  it('an error answer carries no market, so it is not checked (SIM-L8)', () => {
    expect(lateItems({ path: '/bars', status: 503, body: '{"ok": false, "reason": "terminal"}' }, T)).toEqual([])
  })

  it('a path outside the contract is refused, never passed', () => {
    expect(() => lateItems(ok('/ticks', {}), T)).toThrow(/not an endpoint/)
  })
})
