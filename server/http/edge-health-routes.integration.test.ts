import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { EdgeHealthView } from '../../shared/edge-health/view.ts'
import { createAccount } from '../repository/accounts.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { addEdgeHealth } from '../repository/edge-health.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { edgeHealthRoutes } from './edge-health-routes.ts'

/** **«سلامت لبه», read** (SIG-C, D-889): the newest week of the account's series, nothing before the first, GET only. */
let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: 96_938 })).id
})
afterEach(() => { temp.cleanup() })

const read = async (id: string) => edgeHealthRoutes({ db: temp.db }).request(`/accounts/${id}`)
const run = (period_to: string, trend_days: number) => ({
  id: testId(period_to), account_id: accountId, symbol: 'XAUUSD', period_from: '2026-08-05', period_to, days: 60, trend_days, trades: 0,
  sum_r_hundredths: 0, net_minor: 0, start_balance_minor: 1_000_000, max_dd_bp: 0, max_dd_minor: 0, by_hour: [], price_scale: 100, computed_at: INSTANT,
})

describe('GET /api/edge-health/accounts/:id', () => {
  it('says nothing before the first run, and 404 for an account it does not hold', async () => {
    expect(await (await read(accountId)).json()).toEqual({ currency: 'USD', health: null, week: null })
    expect((await read(crypto.randomUUID())).status).toBe(404)
  })

  it('answers the newest week of the account\'s series', async () => {
    addContextProposal(temp.db, { id: testId('proposal'), account_id: accountId, broker_day: '2026-10-30', symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 0, move_atr_hundredths: 0, m5_bars: 102, computed_at: INSTANT })
    addEdgeHealth(temp.db, run('2026-10-23', 9))
    addEdgeHealth(temp.db, run('2026-10-30', 7))
    const view = await (await read(accountId)).json() as EdgeHealthView
    expect(view.health).toMatchObject({ period_to: '2026-10-30', trend_days: 7, few_trend_days: true })
    expect(view.week).toBeNull()
  })
})
