import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import type { Deal, DealsSnapshot } from '../../shared/schemas/deal.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { LivePosition, LiveSnapshot } from '../../shared/schemas/live.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAlerts } from '../repository/alert-events.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createGuard } from './tick.ts'
import { NO_DAY_GATE, NO_ENDS } from './judged-day.ts'

/**
 * **The read that does not answer for the balance, through real ticks** (HOTFIX-BASIS-1, D-1007) — 53270668 on
 * 2026-11-16: first funded that day with 10,000.00; a −24.76 close, then a second position closed; at 18:04:22 the
 * balance held that close and MetaTrader's history did not yet. The day's start derived as +4.92, and R1 (3 % → 0.15) and
 * R30 (5 % → 0.25) both fired at level 3 — and the deals cache kept that read for 24 minutes, its key unchanged.
 *
 *   route (a): balance 9,980.16 holds a +4.92 close; the deals hold its opening, not its close  → derived +4.92
 *   route (b): the deals hold a −4.92 close; the balance 9,975.24 and the snapshot (still floating it) do not → +4.92
 *
 * The broker day is `DEALS`' own 2026-10-06, so its clock samples measure the clock (`opening-basis.integration.test.ts`).
 * Red-proof, against this file alone: `deals-cache.ts` without the agreement check, `dayBasis` as before — R1 at level 3
 * and R30 `breach` stored on the first tick of each route.
 */
const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const LOGIN = 53_270_668
const FUNDED_MINOR = 1_000_000
const MIDNIGHT = 1_791_244_800 // the broker's 2026-10-06 00:00, on its own clock
const AT = (h: number, m: number, s = 0) => MIDNIGHT + h * 3_600 + m * 60 + s
const NOW = new Date((AT(16, 34, 22) - 3 * 3_600) * 1000)
const FIRST = 395_000_001
const SECOND = 395_000_002

const leg = (ticket: number, position_id: number, entry: 'IN' | 'OUT', broker_time_unix: number, money: Partial<Deal> = {}): Deal => ({
  ticket: `DEAL:${String(ticket)}`, order: ticket, position_id, symbol: 'XAUUSD', deal_type: entry === 'IN' ? 'BUY' : 'SELL', entry, price_scale: 100,
  price_scaled: 400_000, volume_lots_hundredths: 1, commission_minor: 0, swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix, ...money,
})
/** −24.76 closed at 16:30:50, the newest deal R1's read held; the second position opened a minute later. */
const SETTLED = [leg(351_000_001, FIRST, 'IN', AT(16, 0)), leg(351_000_002, FIRST, 'OUT', AT(16, 30, 50), { profit_minor: -2_400, commission_minor: -76 }), leg(351_000_003, SECOND, 'IN', AT(16, 31))]
const closeSecond = (profit_minor: number) => leg(351_000_004, SECOND, 'OUT', AT(16, 33), { profit_minor })
const held: LivePosition = {
  ticket: `POSITION:${String(SECOND)}`, symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 1, price_scale: 100, entry_scaled: 400_000,
  stop_scaled: null, target_scaled: null, profit_minor: -492, swap_minor: 0, opened_broker_time_unix: AT(16, 31),
}

const history = (balance_minor: number, deals: readonly Deal[]): DealsSnapshot => ({
  ...DEALS, account: { ...DEALS.account, number: LOGIN, balance_minor }, deals: [...deals],
  deals_refused: [], opening_orders: [], orders: [], orders_refused: [], balance_deal_times: [],
  balance_deals: [{ ticket: 'DEAL:351000000', broker_time_unix: AT(9, 0), amount_minor: FUNDED_MINOR }],
})
const live = (balance_minor: number, positions: readonly LivePosition[] = []): LiveSnapshot => ({
  account: { number: LOGIN, currency: 'USD', balance_minor, equity_minor: balance_minor + positions.reduce((sum, one) => sum + one.profit_minor, 0) },
  positions: [...positions],
})

let temp: TempDb
let reads: number
let snapshot: LiveSnapshot
let deals: DealsSnapshot

const guardOn = () => createGuard({ endsOf: NO_ENDS, dayGateOf: NO_DAY_GATE,
  db: temp.db,
  live: { readLive: () => Promise.resolve({ state: 'present', snapshot }) },
  terminal: { readHistory: () => { reads += 1; return Promise.resolve({ state: 'present', snapshot: deals }) } },
  stops: { readRecorderFiles: () => Promise.resolve([]) },
  now: () => NOW, newId: () => testId('alert'), deliver: () => 'answering',
})
const limitRows = () => listAllAlerts(temp.db).filter((alert) => ['R1', 'R2', 'R30'].includes(alert.rule) && alert.measured.state !== 'ok')

beforeEach(() => {
  temp = makeTempDb()
  const accountId = createAccount(temp.db, makeAccount({
    mt5_account_number: LOGIN, initial_balance_minor: FUNDED_MINOR, opened_on: '2026-10-06', daily_loss_max_bp: 300, risk_pct_max_bp: 100,
  })).id
  saveGuardSettings(temp.db, accountId, { ...DEFAULT_GUARD_SETTINGS, auto_record: 0, prop_daily_dd_max_bp: 500, prop_daily_dd_basis: 'balance_sod' }, INSTANT)
  reads = 0
})
afterEach(() => {
  temp.cleanup()
})

describe('a read that does not answer for the balance, on a first-funded day', () => {
  it('(a) the balance holds a close the history does not: no limit fires, and the next read, caught up, judges the opening', async () => {
    snapshot = live(998_016) // 10,000.00 − 24.76 + 4.92
    deals = history(998_016, SETTLED)
    const guard = guardOn()
    await guard.tick()
    expect(limitRows()).toEqual([])
    expect(guard.status()).toMatchObject({ state: 'watching', day_basis: null })

    deals = history(998_016, [...SETTLED, closeSecond(492)])
    await guard.tick()
    expect(limitRows()).toEqual([])
    expect(guard.status()).toMatchObject({ day_basis: 'opening', balance_at_day_start_minor: FUNDED_MINOR, day_pnl_minor: -1_984 })
  })

  it('(b) the deals hold a losing close the balance and the snapshot do not: no limit fires', async () => {
    snapshot = live(997_524, [held]) // the −4.92 still floating
    deals = history(997_524, [...SETTLED, closeSecond(-492)])
    const guard = guardOn()
    await guard.tick()
    expect(limitRows()).toEqual([])
    expect(guard.status()).toMatchObject({ day_basis: null })

    snapshot = live(997_032)
    deals = history(997_032, [...SETTLED, closeSecond(-492)])
    await guard.tick()
    expect(limitRows()).toEqual([])
    expect(guard.status()).toMatchObject({ day_basis: 'opening', balance_at_day_start_minor: FUNDED_MINOR, day_pnl_minor: -2_968 })
  })

  it('a read that never agrees is asked once more, then left a minute — and never stores an alert', async () => {
    snapshot = live(998_016)
    deals = history(998_016, SETTLED)
    const guard = guardOn()
    await guard.tick()
    await guard.tick()
    await guard.tick()
    expect(reads).toBe(2)
    expect(limitRows()).toEqual([])
    expect(guard.status()).toMatchObject({ state: 'watching', day_basis: null })
  })
})
