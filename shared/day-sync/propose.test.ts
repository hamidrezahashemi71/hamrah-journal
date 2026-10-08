import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DEALS, DEALS_CLOCK_STUCK } from '../../server/test-support/deals-snapshot.ts'
import { makeCardOfKind, makeTradeCard } from '../../server/test-support/fixtures.ts'
import { CARD_KINDS } from '../card-kinds/index.ts'
import type { Card } from '../schemas/card.ts'
import type { DayOrder } from '../schemas/day-order.ts'
import type { Deal, DealsSnapshot } from '../schemas/deal.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { proposeDaySync, type DaySyncInput } from './propose.ts'

/**
 * **The day sync's engine against his own 2026-10-06** (day 23A-2) — `DEALS` is that day as the connector
 * answered it: three openings (gold 0.01, US30 0.01, gold 0.15), two closes, three cancelled pending orders,
 * a clock measured at +03:00. His machine is in Tehran, and which local day a deal falls on depends on that,
 * so every case runs there.
 */

const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const instrument = (symbol: string, price_scale: number, value_per_unit_minor: number): Instrument => ({
  symbol, price_scale, value_per_unit_minor, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30',
  confirmed_login: null, fill_login: null, fill_ticket: null, fill_open_price_scaled: null,
  fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null,
})
const JOURNAL = [instrument('XAUUSD', 100, 10_000), instrument('US30', 10, 100)]

const ACCOUNT = 'acct-his'
const DAY = '2026-10-06'

function input(overrides: Partial<DaySyncInput> = {}): DaySyncInput {
  return { day: DAY, snapshot: DEALS, instruments: JOURNAL, binding: 'matching', ticketed: [], dayCards: [], ...overrides }
}

const ok = (proposal: ReturnType<typeof proposeDaySync>) => {
  if (!proposal.ok) throw new Error(`refused: ${JSON.stringify(proposal.refusal)}`)
  return proposal
}

/** The broker's 10-06 midnight, on its own clock encoded as UTC (as `terminal-deals.ts` builds it). */
const BROKER_MIDNIGHT = 1_791_244_800

const opening = (overrides: Partial<Deal>): Deal => ({
  ticket: 'DEAL:900000001', order: 900_000_001, position_id: 900_000_001, symbol: 'XAUUSD', deal_type: 'BUY',
  entry: 'IN', price_scale: 100, price_scaled: 414_000, volume_lots_hundredths: 1, commission_minor: -7,
  swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: BROKER_MIDNIGHT + 43_200, ...overrides,
})

describe('his 2026-10-06', () => {
  it('proposes a #trade for each of his three openings, in the order he took them, all ticked', () => {
    const { rows } = ok(proposeDaySync(input()))
    expect(rows.map((row) => [row.ticket, row.kind, row.ticked])).toEqual([
      ['DEAL:341997839', 'TRADE', true],
      ['DEAL:342046468', 'TRADE', true],
      ['DEAL:342074340', 'TRADE', true],
    ])
  })

  it('writes the deal’s own figures: the four facts, the costs, the broker’s stamp and his instant', () => {
    const [gold] = ok(proposeDaySync(input())).rows
    expect(gold?.columns).toEqual({
      symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 414_674, volume_lots_hundredths: 1,
      // His opening order carried no stop (D-319): none is invented.
      stop_price_scaled: null, target_price_scaled: null,
      mt5_ticket: 'DEAL:341997839', commission_minor: -7, swap_minor: 0, mt5_broker_time: '2026-10-06T11:35:33',
      occurred_at: '2026-10-06T12:05:33+03:30',
    })
    expect(gold?.plan).toBeNull()
  })

  it('writes no plan for his three cancelled orders and no result for his two closes — it counts them', () => {
    const proposal = ok(proposeDaySync(input()))
    expect(proposal.rows.map((row) => row.kind)).toEqual(['TRADE', 'TRADE', 'TRADE'])
    expect(proposal.not_yet).toEqual({ ended_orders: 3, closing_deals: 2 })
  })

  it('proposes nothing it already holds, the second time — every opening is "already synced"', () => {
    const ticketed = ['DEAL:341997839', 'DEAL:342046468', 'DEAL:342074340'].map((ticket) =>
      makeTradeCard(ACCOUNT, { id: ticket, mt5_ticket: ticket }),
    )
    const proposal = ok(proposeDaySync(input({ ticketed })))
    expect(proposal.rows).toEqual([])
    expect(proposal.synced.map((row) => row.ticket)).toEqual(['DEAL:341997839', 'DEAL:342046468', 'DEAL:342074340'])
  })

  it('refuses a symbol the journal has no row for by name, and still proposes the rest', () => {
    const proposal = ok(proposeDaySync(input({ instruments: [JOURNAL[0] as Instrument] })))
    expect(proposal.rows.map((row) => row.ticket)).toEqual(['DEAL:341997839', 'DEAL:342074340'])
    expect(proposal.refused).toEqual([
      { ticket: 'DEAL:342046468', symbol: 'US30', refusal: { reason: 'unknown-symbol', symbol: 'US30' } },
    ])
  })
})

describe('which day a fact belongs to', () => {
  it('is his local day: 23:59:59 is the tab’s, 00:00:00 is the next', () => {
    // Broker 23:29:59 is UTC 20:29:59 at +03:00, which is 23:59:59 in Tehran.
    const lastSecond = opening({ ticket: 'DEAL:900000001', broker_time_unix: BROKER_MIDNIGHT + 84_599 })
    const nextDay = opening({ ticket: 'DEAL:900000002', order: 900_000_002, position_id: 900_000_002, broker_time_unix: BROKER_MIDNIGHT + 84_600 })
    const snapshot: DealsSnapshot = { ...DEALS, deals: [lastSecond, nextDay], orders: [] }
    expect(ok(proposeDaySync(input({ snapshot }))).rows.map((row) => row.ticket)).toEqual(['DEAL:900000001'])
    expect(ok(proposeDaySync(input({ snapshot, day: '2026-10-07' }))).rows.map((row) => row.ticket)).toEqual(['DEAL:900000002'])
  })
})

describe('the sync is refused as a whole', () => {
  it('when the clock cannot be measured — the day of a deal is then unknown (D-321)', () => {
    expect(proposeDaySync(input({ snapshot: DEALS_CLOCK_STUCK }))).toEqual({
      ok: false,
      refusal: { reason: 'clock', clock: 'quote-not-advancing', detail: expect.any(String) as string },
    })
  })

  it.each(['mismatched', 'unbound'] as const)('when the terminal is %s (D-244)', (binding) => {
    expect(proposeDaySync(input({ binding }))).toEqual({ ok: false, refusal: { reason: 'binding', binding } })
  })
})

describe('a pending order', () => {
  /** A Buy Limit set up at broker 12:00 (his 12:30) and filled: his decision, made in MetaTrader (R-c). */
  const limit: DayOrder = {
    ticket: 'ORDER:900000010', symbol: 'XAUUSD', placed_type: 'BUY_LIMIT', direction: 'LONG', state: 'FILLED',
    setup_unix: BROKER_MIDNIGHT + 43_200, done_unix: BROKER_MIDNIGHT + 43_800, position_id: 900_000_010,
    volume_lots_hundredths: 10, price_scale: 100, entry_scaled: 414_000, stop_scaled: 413_500, target_scaled: 415_000,
  }
  const filled = opening({ ticket: 'DEAL:900000011', order: 900_000_010, position_id: 900_000_010, broker_time_unix: BROKER_MIDNIGHT + 43_800, volume_lots_hundredths: 10 })
  const snapshot: DealsSnapshot = { ...DEALS, deals: [filled], orders: [limit] }

  it('becomes a ticked #plan at its setup time, and its deal a #trade recorded from that plan', () => {
    const { rows } = ok(proposeDaySync(input({ snapshot })))
    expect(rows.map((row) => [row.ticket, row.kind, row.ticked, row.plan])).toEqual([
      ['ORDER:900000010', 'PLAN', true, null],
      ['DEAL:900000011', 'TRADE', true, { row_ticket: 'ORDER:900000010' }],
    ])
    expect(rows[0]?.columns).toMatchObject({
      plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:900000010', entry_price_scaled: 414_000,
      stop_price_scaled: 413_500, occurred_at: '2026-10-06T12:30:00+03:30',
    })
  })

  it('already in the journal is "already synced", and its deal links to that card', () => {
    const plan: Card = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { id: 'plan-1', mt5_ticket: 'ORDER:900000010', plan_source: 'PENDING_ORDER' })
    const proposal = ok(proposeDaySync(input({ snapshot, ticketed: [plan] })))
    expect(proposal.synced).toEqual([{ ticket: 'ORDER:900000010', kind: 'PLAN' }])
    expect(proposal.rows.map((row) => [row.ticket, row.plan])).toEqual([['DEAL:900000011', { card_id: 'plan-1' }]])
  })

  it('placed as a market order is never a plan (R-c)', () => {
    const market: DayOrder = { ...limit, placed_type: 'BUY', entry_scaled: null }
    const proposal = ok(proposeDaySync(input({ snapshot: { ...snapshot, orders: [market] } })))
    expect(proposal.rows.map((row) => row.kind)).toEqual(['TRADE'])
  })
})

describe('a #trade he wrote by hand (§4, D-311)', () => {
  /**
   * **His own pair**: the 0.15-lot deal is 15:16:13 on his clock, and he typed a `#trade` at 15:22 with no
   * ticket — 5 min 47 s apart. The row is NAMED beside it and left unticked; nothing links them here.
   */
  it('leaves the deal’s row unticked and names the card that may already be it', () => {
    const typed = makeTradeCard(ACCOUNT, {
      id: 'typed', day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 15,
    })
    const big = ok(proposeDaySync(input({ dayCards: [typed] }))).rows.find((row) => row.ticket === 'DEAL:342074340')
    expect(big?.ticked).toBe(false)
    expect(big?.twin).toEqual({ card_id: 'typed', occurred_at: typed.occurred_at, updated_at: typed.updated_at })
  })

  /** **His other half of the pair**: a `#plan` he typed beside a pending order the sync would write (S1, 23A-2). */
  it('leaves a pending order’s plan row unticked beside a #plan he wrote by hand', () => {
    const order: DayOrder = {
      ticket: 'ORDER:900000020', symbol: 'XAUUSD', placed_type: 'BUY_STOP', direction: 'LONG', state: 'PLACED',
      setup_unix: BROKER_MIDNIGHT + 43_200, done_unix: null, position_id: null, volume_lots_hundredths: 15,
      price_scale: 100, entry_scaled: 419_597, stop_scaled: null, target_scaled: null,
    }
    const typed = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, {
      id: 'typed-plan', day: DAY, occurred_at: '2026-10-06T12:35:00+03:30', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 15,
    })
    const [row] = ok(proposeDaySync(input({ snapshot: { ...DEALS, deals: [], orders: [order] }, dayCards: [typed] }))).rows
    expect(row?.ticked).toBe(false)
    expect(row?.twin?.card_id).toBe('typed-plan')
  })

  it('is no twin on another volume, and none once it holds a ticket', () => {
    const otherVolume = makeTradeCard(ACCOUNT, { id: 'a', day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', volume_lots_hundredths: 20 })
    const ticketed = makeTradeCard(ACCOUNT, { id: 'b', day: DAY, occurred_at: '2026-10-06T15:22:00+03:30', volume_lots_hundredths: 15, mt5_ticket: 'DEAL:1' })
    const rows = ok(proposeDaySync(input({ dayCards: [otherVolume, ticketed] }))).rows
    expect(rows.every((row) => row.ticked && row.twin === null)).toBe(true)
  })
})
