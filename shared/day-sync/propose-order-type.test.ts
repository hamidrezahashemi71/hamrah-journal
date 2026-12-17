import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DEALS } from '../../server/test-support/deals-snapshot.ts'
import { NO_FRAME, NO_READING } from '../../server/test-support/instrument-row.ts'
import type { DayOrder } from '../schemas/day-order.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { proposeDaySync, type DaySyncInput } from './propose.ts'

/**
 * **A `#trade` row carries how its opening order was placed** (GREEN-4, 0069, D-983) — his 2026-10-06, with the filled
 * orders of two of its three openings added to the read: the gold 0.15 as a Buy Stop, US30 at market; the gold 0.01's
 * order not returned. Red-proof, against this file alone: the `order_type` spread taken out of `propose.ts`'s columns.
 */
const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const instrument = (symbol: string, price_scale: number, value_per_unit_minor: number): Instrument => ({
  account_id: 'acct-his', ...NO_READING, ...NO_FRAME,
  symbol, price_scale, value_per_unit_minor, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30',
  confirmed_login: null, fill_login: null, fill_ticket: null, fill_open_price_scaled: null,
  fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null,
})

const filled = (order: number, symbol: string, placed: DayOrder['placed_type'], at: number, scale: number): DayOrder => ({
  ticket: `ORDER:${String(order)}`, symbol, placed_type: placed, direction: 'LONG', state: 'FILLED', setup_unix: at - 60, done_unix: at,
  position_id: order, volume_lots_hundredths: 1, price_scale: scale, entry_scaled: null, stop_scaled: null, target_scaled: null,
})

const snapshot = {
  ...DEALS,
  orders: [
    ...DEALS.orders,
    filled(385_816_903, 'XAUUSD', 'BUY_STOP', 1_791_297_973, 100),
    filled(385_787_639, 'US30', 'BUY', 1_791_294_662, 10),
  ],
}

const input: DaySyncInput = {
  day: '2026-10-06', snapshot, instruments: [instrument('XAUUSD', 100, 10_000), instrument('US30', 10, 100)], binding: 'matching',
  ticketed: [], dayCards: [], deletedTicketed: [], openPlans: [], closedPlanIds: [], executorTickets: [], clockHistory: [], stopReads: null, balanceFacts: null,
}

describe('a #trade row and its opening order', () => {
  it('writes STOP and MARKET from the read, and nothing for an order the read did not return', () => {
    const proposal = proposeDaySync(input)
    if (!proposal.ok) throw new Error(JSON.stringify(proposal.refusal))
    const openings = proposal.rows.filter((row) => ['DEAL:341997839', 'DEAL:342046468', 'DEAL:342074340'].includes(row.ticket))
    expect(openings.map((row) => [row.ticket, row.columns.order_type])).toEqual([
      ['DEAL:341997839', undefined], ['DEAL:342046468', 'MARKET'], ['DEAL:342074340', 'STOP'],
    ])
  })

  it('never puts an order type on the #result a closing deal becomes', () => {
    const proposal = proposeDaySync(input)
    if (!proposal.ok) throw new Error(JSON.stringify(proposal.refusal))
    const closes = proposal.rows.filter((row) => row.ticket === 'DEAL:342133428' || row.ticket === 'DEAL:342001982')
    expect(closes.length).toBe(2)
    expect(closes.every((row) => !('order_type' in row.columns))).toBe(true)
  })
})
