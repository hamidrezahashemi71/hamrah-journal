import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DEALS } from '../../server/test-support/deals-snapshot.ts'
import { makeCardOfKind } from '../../server/test-support/fixtures.ts'
import { CARD_KINDS } from '../card-kinds/index.ts'
import type { Card } from '../schemas/card.ts'
import type { DayOrder } from '../schemas/day-order.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { proposeDaySync, type DaySyncInput } from './propose.ts'
import { NO_FRAME, NO_READING } from '../../server/test-support/instrument-row.ts'

/**
 * **A plan the broker's own order state closes** (day 23B-5, HAMRAH_DAY_SYNC_SPEC §3 and §6, D-359). His Buy Stop
 * 0.20 @ 4195.97 (`ORDER:385836186`, placed broker 15:17:53, cancelled 16:33:56, +03:00) is the case: here a plan
 * holds its ticket, so the broker's cancellation closes that plan, with the state and the stamp as evidence.
 */

const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const XAUUSD: Instrument = {
  account_id: 'acct-his', ...NO_READING, ...NO_FRAME,
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30',
  confirmed_login: null, fill_login: null, fill_ticket: null, fill_open_price_scaled: null,
  fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null,
}
const ACCOUNT = 'acct-his'
const BUY_STOP = 'ORDER:385836186'

const planOn = (ticket: string | null, overrides: Partial<Card> = {}): Card =>
  makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, {
    id: 'his-plan', day: '2026-10-06', occurred_at: '2026-10-06T15:48:00+03:30', symbol: 'XAUUSD', direction: 'LONG',
    entry_price_scaled: 419_597, volume_lots_hundredths: 20, mt5_ticket: ticket,
    plan_source: ticket === null ? null : 'PENDING_ORDER', ...overrides,
  })

function input(overrides: Partial<DaySyncInput> = {}): DaySyncInput {
  return {
    day: '2026-10-06', snapshot: { ...DEALS, deals: [] }, instruments: [XAUUSD], binding: 'matching', ticketed: [], dayCards: [],
    deletedTicketed: [], openPlans: [], closedPlanIds: [], executorTickets: [], clockHistory: [], stopReads: null, balanceFacts: null, ...overrides,
  }
}
const proposal = (overrides: Partial<DaySyncInput> = {}) => {
  const answer = proposeDaySync(input(overrides))
  if (!answer.ok) throw new Error('refused')
  return answer
}

describe('a plan holding an order the broker cancelled', () => {
  const plan = planOn(BUY_STOP)
  const held = { ticketed: [plan], openPlans: [plan] }

  it('is closed by the broker: the order’s state and the broker’s stamp of its end, placed by its date', () => {
    expect(proposal(held).closures).toEqual([{
      ticket: BUY_STOP, plan: { card_id: 'his-plan', occurred_at: '2026-10-06T15:48:00+03:30' }, symbol: 'XAUUSD',
      state: 'CANCELED', broker_time: '2026-10-06T16:33:56', closed_at: '2026-10-06T17:03:56+03:30',
      day: '2026-10-06', clock_assumed: false,
    }])
  })

  it('is not also offered as a plan to write', () => {
    expect(proposal(held).rows.map((row) => row.ticket)).not.toContain(BUY_STOP)
  })

  it('once closed, is already synced — never closed twice', () => {
    const answer = proposal({ ...held, openPlans: [], closedPlanIds: ['his-plan'] })
    expect(answer.closures).toEqual([])
    expect(answer.synced).toContainEqual({ ticket: BUY_STOP, kind: 'PLAN' })
  })

  it('is left alone when a trade is recorded from it — it is not open, so there is nothing to close', () => {
    expect(proposal({ ...held, openPlans: [] }).closures).toEqual([])
  })

  it('is closed on the tab of the day the order ENDED, not the day it was placed', () => {
    const lateEnd: DayOrder = { ...(DEALS.orders.find((order) => order.ticket === BUY_STOP) as DayOrder), done_unix: 1_791_331_200 + 3_600 }
    const snapshot = { ...DEALS, deals: [], orders: [lateEnd] }
    expect(proposal({ ...held, snapshot }).closures).toEqual([])
    expect(proposal({ ...held, snapshot, day: '2026-10-07' }).closures.map((row) => [row.ticket, row.day])).toEqual([[BUY_STOP, '2026-10-07']])
  })
})

describe('what is never a closure', () => {
  it('a plan he typed with no ticket — not matched by symbol, side, volume, price or time', () => {
    const typed = planOn(null)
    expect(proposal({ dayCards: [typed], openPlans: [typed] }).closures).toEqual([])
  })

  it('an order that filled', () => {
    const filled = DEALS.orders.find((order) => order.ticket === BUY_STOP) as DayOrder
    const plan = planOn(BUY_STOP)
    const snapshot = { ...DEALS, deals: [], orders: [{ ...filled, state: 'FILLED' as const }] }
    expect(proposal({ snapshot, ticketed: [plan], openPlans: [plan] }).closures).toEqual([])
  })
})
