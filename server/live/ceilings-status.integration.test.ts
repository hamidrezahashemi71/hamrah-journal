import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { brokerMidnight } from '../../shared/broker-day.ts'
import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { LiveSnapshot } from '../../shared/schemas/live.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { defineInstrument } from '../repository/define-instrument.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { seedOrder } from '../test-support/ceiling-day.ts'
import { INSTANT, makeAccount, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { NO_EVIDENCE, NO_READING } from '../test-support/instrument-row.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createGuard } from './tick.ts'

/**
 * SIZE-CEIL-1 (D-1253): the guard's own tick leaves the ceilings in its status — from the same read it judged and the
 * journal's cards — and a reading that throws leaves the field out, reported, with the rest of the status standing.
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

const LOGIN = 53_196_379
const MIDNIGHT = brokerMidnight('2026-10-06')
const BROKER_NOW = MIDNIGHT + 14 * 3_600
const NOW = new Date((BROKER_NOW - 3 * 3_600) * 1000)
const deal = (ticket: number, entry: Deal['entry'], at: number, profit_minor = 0): Deal => ({
  ticket: `DEAL:${String(ticket)}`, order: ticket, position_id: 386_000_001, symbol: 'XAUUSD', deal_type: entry === 'IN' ? 'BUY' : 'SELL', entry,
  price_scale: 100, price_scaled: 415_000, volume_lots_hundredths: 5, commission_minor: 0, swap_minor: 0, profit_minor, fee_minor: 0, broker_time_unix: at,
})
// He started the day at 10,000.00 and lost 50.00 on one gold trade.
const HISTORY: DealsSnapshot = {
  ...DEALS, account: { ...DEALS.account, number: LOGIN, balance_minor: 995_000 },
  deals_refused: [], opening_orders: [], orders: [], orders_refused: [], balance_deals: [], balance_deal_times: [],
  deals: [deal(342_000_003, 'IN', MIDNIGHT + 9 * 3600), deal(342_000_004, 'OUT', MIDNIGHT + 10 * 3600, -5_000)],
}
const LIVE: LiveSnapshot = { account: { number: LOGIN, currency: 'USD', balance_minor: 995_000, equity_minor: 995_000 }, positions: [] }

let temp: TempDb
let accountId: string
let reported: unknown[]
const guardOn = (dayGateOf: () => null) => createGuard({
  db: temp.db, live: { readLive: () => Promise.resolve({ state: 'present', snapshot: LIVE }) }, terminal: { readHistory: () => Promise.resolve({ state: 'present', snapshot: HISTORY }) },
  stops: { readRecorderFiles: () => Promise.resolve([]) }, now: () => NOW, newId: () => testId('alert'), deliver: () => 'never', endsOf: () => null, dayGateOf,
  report: (cause) => reported.push(cause),
})
async function statusOf(dayGateOf: () => null = () => null) {
  const guard = guardOn(dayGateOf)
  await guard.tick()
  const status = guard.status()
  if (status.state !== 'watching') throw new Error(`not watching: ${status.state}`)
  return status
}

beforeEach(() => {
  temp = makeTempDb('none')
  reported = []
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, daily_loss_max_bp: 200, risk_pct_max_bp: 100, rr_min_hundredths: null })).id
  saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, auto_record: 0, prop_open_risk_max_bp: 200 }, INSTANT)
  defineInstrument(temp.db, { account_id: accountId, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, risk_per_trade_bp: 100, day_loss_max_bp: 150, value_source: 'SEEDED', ...NO_EVIDENCE, ...NO_READING, created_at: INSTANT, updated_at: INSTANT })
  lost('2026-10-06', 386_000_001, 5_000, 'DEAL:342000004')
})
/** One gold trade of 0.10 lot risking 100.00, opened at 09:00 broker and stopped at 10:00 by `closing`. */
function lost(day: string, position: number, loss_minor: number, closing = `DEAL:${String(position)}2`): void {
  const trade = createCard(temp.db, makeTradeCard(accountId, {
    mt5_broker_time: `${day}T09:00:00`, mt5_ticket: `DEAL:${String(position)}1`, mt5_position_ticket: `POSITION:${String(position)}`,
    entry_price_scaled: 400_000, stop_price_scaled: 399_000, target_price_scaled: null, volume_lots_hundredths: 10, commission_minor: 0, swap_minor: 0,
  }), { by: 'system' })
  createCard(temp.db, makeResultCard(accountId, { settles_card_id: trade.id, mt5_broker_time: `${day}T10:00:00`, mt5_ticket: closing, loss_minor }), { by: 'system' })
}
afterEach(() => { temp.cleanup() })

describe('the ceilings in the guard’s status', () => {
  it('are made at the judging: the day’s losing trade counted, and gold’s ceiling', async () => {
    const { ceilings } = await statusOf()
    expect(reported).toEqual([])
    expect(ceilings).toMatchObject({ day_losses: [{ symbol: 'XAUUSD', net_minor: -5_000, trades: 1 }], closes_without_card: 0, day_stop_at: null, symbols: [{ state: 'SIZED' }] })
    expect(ceilings?.symbols.map((one) => one.symbol)).toEqual(['XAUUSD'])
  })

  // Each input its own: the week from the broker's Monday, R by the instrument, the live order in the open risk, R8's reading.
  it('are of the whole week, of the orders waiting and of the account’s own frame', async () => {
    lost('2026-10-05', 385_000_001, 36_000)
    seedOrder(temp.db, accountId, LOGIN, { symbol: 'XAUUSD', direction: 'SHORT', status: 'PLACED', risk_minor: 15_000 }, MIDNIGHT)
    const { ceilings } = await statusOf()
    expect(ceilings?.symbols).toEqual([
      { symbol: 'XAUUSD', state: 'NO_PLAN', money_minor: 5_000, bp: 50, limit: 'OPEN_RISK', no_plan: 'WEEK_KILL', unknown: null, week_r_hundredths: -410 },
    ])
  })

  // FOUND 4, his ruling of 2026-12-26: MetaTrader's day holds the loss and no card does — in the bin, or never recorded.
  it.each([
    ['the trade is in the bin', 'settles_card_id IS NULL'],
    ['the result is in the bin', 'settles_card_id IS NOT NULL'],
  ])('are not known while a close of today is on no card: %s', async (_what, which) => {
    const [{ id }] = temp.db.prepare(`SELECT id FROM cards WHERE account_id = ? AND ${which}`).all(accountId) as [{ id: string }]
    deleteCard(temp.db, id, INSTANT)
    const { ceilings } = await statusOf()
    expect(ceilings).toMatchObject({ day_losses: [], closes_without_card: 1, day_stop_at: null, symbols: [{ state: 'UNKNOWN', unknown: 'CLOSE_WITHOUT_CARD', week_r_hundredths: null }] })
  })

  it('left out when their reading throws, which is reported — the status still stands', async () => {
    // The day's gate is read just before the ceilings, after the judging: the orders' table gone there is a read of theirs that throws.
    const status = await statusOf(() => {
      temp.db.exec('ALTER TABLE executor_orders RENAME TO executor_orders_gone')
      return null
    })
    expect(status).not.toHaveProperty('ceilings')
    expect(status).toMatchObject({ day_gate: null, day_pnl_minor: -5_000 })
    expect(reported.map(String)).toEqual([expect.stringContaining('executor_orders')])
  })
})
