import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { LiveSnapshot } from '../../shared/schemas/live.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts } from '../repository/alert-events.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { defineInstrument, definitionRow } from '../repository/define-instrument.ts'
import { getInstrument } from '../repository/instruments.ts'
import { createInstrumentAuto, type InstrumentAuto } from '../terminal/instrument-auto.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createGuard } from './tick.ts'
import { NO_DAY_GATE, NO_ENDS } from './judged-day.ts'

/**
 * **An account first funded today, through one real tick** (TERM-1 item 00, D-829) — his live defect of 2026-10-30,
 * 16:49: Alpari 53238766, funded with 25,000.00 at 13:30 broker, read at 16:49. MetaTrader's balance row for the funding
 * is one of today's, so the day-start balance derived as 25,000.00 − 0 − 25,000.00 = 0, and every cap read 0.00:
 * «سقف ریسک روزانه 0.00 USD», «سقف هر معامله 0.00 USD», «ریسک باز پراپ: جای 0.00 USD».
 *
 * Worked by hand, his rules (budget 2%, per trade 1%, daily loss 5%) of the opening 25,000.00:
 *   budget 500.00 · per trade 250.00 · R1's limit 1,250.00 — and the strip says the day is judged from the opening.
 *
 * The broker day is `DEALS`' own 2026-10-06, so its real clock samples measure the clock (`tick.integration.test.ts`).
 * Red-proof, against this file alone: `dayFigures` without the opening basis — every figure below read 0.
 */
const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const LOGIN = 53_238_766
const OPENING_MINOR = 2_500_000
const MIDNIGHT = 1_791_244_800 // the broker's 2026-10-06 00:00, on its own clock
const BROKER_NOW = MIDNIGHT + 16 * 3_600 + 49 * 60
const NOW = new Date((BROKER_NOW - 3 * 3_600) * 1000)

const HISTORY: DealsSnapshot = {
  ...DEALS,
  account: { ...DEALS.account, number: LOGIN, balance_minor: OPENING_MINOR },
  deals: [], deals_refused: [], opening_orders: [], orders: [], orders_refused: [], balance_deal_times: [],
  balance_deals: [{ ticket: 'DEAL:350800001', broker_time_unix: MIDNIGHT + 13 * 3_600 + 30 * 60, amount_minor: OPENING_MINOR }],
}
const LIVE: LiveSnapshot = { account: { number: LOGIN, currency: 'USD', balance_minor: OPENING_MINOR, equity_minor: OPENING_MINOR }, positions: [] }

let temp: TempDb
let accountId: string
let history: DealsSnapshot
let live: LiveSnapshot

const guardOn = (instruments?: InstrumentAuto) => createGuard({ endsOf: NO_ENDS, dayGateOf: NO_DAY_GATE,
  db: temp.db, ...(instruments === undefined ? {} : { instruments }),
  live: { readLive: () => Promise.resolve({ state: 'present', snapshot: live }) },
  terminal: { readHistory: () => Promise.resolve({ state: 'present', snapshot: history }) },
  stops: { readRecorderFiles: () => Promise.resolve([]) },
  now: () => NOW, newId: () => testId('alert'), deliver: () => 'answering',
})

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({
    mt5_account_number: LOGIN, initial_balance_minor: OPENING_MINOR, opened_on: '2026-10-06', daily_loss_max_bp: 500, risk_pct_max_bp: 100,
  })).id
  saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, auto_record: 0 }, INSTANT)
  history = HISTORY
  live = LIVE
})
afterEach(() => {
  temp.cleanup()
})

describe('a tick on an account first funded today', () => {
  it('sizes the day from the opening balance and says so — never from 0', async () => {
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toMatchObject({
      state: 'watching', day_basis: 'opening', balance_at_day_start_minor: OPENING_MINOR,
      budget: { budget_minor: 50_000 },
      sizing: { per_trade_minor: 25_000 },
      prop: { basis_minor: OPENING_MINOR },
    })
  })

  /**
   * His day as it stood at 16:49 (owner's check, 2026-10-30): the two connection-test trades had moved the balance to
   * 25,001.20. The initial balance is compared with the FUNDING — the balance row of 25,000.00 — never with the balance
   * now, or the two would disagree by 1.20 and the day would be «نامعلوم» again.
   *
   *   realized = +1.25 − 0.05 = +1.20     derived = 25,001.20 − 1.20 − 25,000.00 = 0     funded 25,000.00 = initial
   */
  it('compares his initial balance with the funding, not with the balance the two test trades left', async () => {
    const at = MIDNIGHT + 14 * 3_600
    const leg = (ticket: number, position_id: number, entry: 'IN' | 'OUT', broker_time_unix: number, profit_minor = 0) => ({
      ticket: `DEAL:${String(ticket)}`, order: ticket, position_id, symbol: 'XAUUSD', deal_type: 'BUY' as const, entry, price_scale: 100,
      price_scaled: 400_000, volume_lots_hundredths: 1, commission_minor: 0, swap_minor: 0, profit_minor, fee_minor: 0, broker_time_unix,
    })
    const balance_minor = OPENING_MINOR + 120
    history = { ...HISTORY, account: { ...HISTORY.account, balance_minor }, deals: [
      leg(350_850_298, 395_287_194, 'IN', at), leg(350_850_299, 395_287_194, 'OUT', at + 300, 125),
      leg(350_850_300, 395_290_600, 'IN', at + 600), leg(350_850_301, 395_290_600, 'OUT', at + 900, -5),
    ] }
    live = { ...LIVE, account: { ...LIVE.account, balance_minor, equity_minor: balance_minor } }
    const guard = guardOn()
    await guard.tick()
    expect(guard.status()).toMatchObject({ day_basis: 'opening', balance_at_day_start_minor: OPENING_MINOR, budget: { budget_minor: 50_000 } })
  })

  /** TERM-1 item 1 (D-831), through the tick: 53196379's proof on the same server, and no press. */
  it('confirms XAUUSD on the new login by itself, from the deals the tick reads', async () => {
    const SPEC = {
      symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 1_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
      currency_profit: 'USD', account_currency: 'USD', account_login: LOGIN, server: HISTORY.account.server, tick_value_symmetric: true,
    }
    const old = createAccount(temp.db, makeAccount({ mt5_account_number: 53_196_379 })).id
    temp.db.prepare('DELETE FROM instruments').run() // this fixture's trigger seeds every account; a new account defines nothing (D-486)
    defineInstrument(temp.db, definitionRow(old, 'XAUUSD', { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 },
      { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 },
      { ...SPEC, account_login: 53_196_379 }, '2026-10-29T12:00:00+03:30'))
    await guardOn(createInstrumentAuto({ db: temp.db, terminal: { readSpecification: () => Promise.resolve({ state: 'present', spec: SPEC }) } })).tick()
    expect(getInstrument(temp.db, accountId, 'XAUUSD')).toMatchObject({ value_source: 'MANUAL', fill_ticket: 'POSITION:385735537', spec_login: LOGIN })
  })

  it('logs the day’s numbers on R15 from the opening balance', async () => {
    await guardOn().tick()
    expect(listAllAlerts(temp.db).find((alert) => alert.rule === 'R15')?.measured).toMatchObject({
      budget_minor: 50_000, balance_at_day_start_minor: OPENING_MINOR, risk_per_trade_minor: 25_000,
    })
  })
})
