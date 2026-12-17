import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Instrument } from '../../shared/schemas/instrument.ts'
import { createAccount } from '../repository/accounts.ts'
import { getInstrument } from '../repository/instruments.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **`PUT /api/accounts/:id/instruments/:symbol/risk-frame`** (RISK-FRAME-1, D-1207): his frame for one symbol, through the app
 * as the settings block sends it — the row as written; a 400 for a bad body or a risk above its cap; a 404 for no account
 * or no such instrument of it; nothing written by a refusal; and a write from another site refused by the request rule
 * that stands in front of it (C16).
 */
let temp: TempDb
let account: string
beforeEach(() => {
  temp = makeTempDb() // each account takes XAUUSD and US30, the two every journal held before 0027
  account = createAccount(temp.db, makeAccount({ name: 'Alpari-25K' })).id
})
afterEach(() => { temp.cleanup() })

const app = () => createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
const put = (body: unknown, { id = account, symbol = 'XAUUSD', headers = {} }: { id?: string; symbol?: string; headers?: Record<string, string> } = {}) =>
  app().request(`/api/accounts/${id}/instruments/${symbol}/risk-frame`, { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
const tableNow = (): string => JSON.stringify(temp.db.prepare('SELECT * FROM instruments ORDER BY account_id, symbol').all())

describe('PUT /api/accounts/:id/instruments/:symbol/risk-frame', () => {
  it('writes the frame and answers the row as it now stands', async () => {
    const before = getInstrument(temp.db, account, 'XAUUSD')
    const response = await put({ risk_per_trade_bp: 50, day_loss_max_bp: 100 })
    expect(response.status).toBe(200)
    expect((await response.json()) as Instrument).toEqual({ ...before, risk_per_trade_bp: 50, day_loss_max_bp: 100 })
    expect(getInstrument(temp.db, account, 'XAUUSD')).toEqual({ ...before, risk_per_trade_bp: 50, day_loss_max_bp: 100 })

    // And back to none: the same route, both null.
    expect(await (await put({ risk_per_trade_bp: null, day_loss_max_bp: null })).json()).toEqual(before)
  })

  it.each([
    ['a risk above its cap', { risk_per_trade_bp: 150, day_loss_max_bp: 100 }],
    ['a risk of 0', { risk_per_trade_bp: 0, day_loss_max_bp: null }],
    ['a cap past 100 %', { risk_per_trade_bp: null, day_loss_max_bp: 10_001 }],
    ['a risk of 1.5 basis points', { risk_per_trade_bp: 1.5, day_loss_max_bp: null }],
    ['a risk as text', { risk_per_trade_bp: '50', day_loss_max_bp: null }],
    ['a body with one number', { risk_per_trade_bp: 50 }],
    ['a body with a third key', { risk_per_trade_bp: 50, day_loss_max_bp: null, updated_at: '2026-12-17T12:00:00+03:30' }],
  ])('refuses %s with a 400, and writes nothing', async (_what, body) => {
    const table = tableNow()
    expect((await put(body)).status).toBe(400)
    expect(tableNow()).toBe(table)
  })

  it('answers 404 for an account that does not exist, or a symbol it does not define — and writes nothing', async () => {
    const table = tableNow()
    expect((await put({ risk_per_trade_bp: 50, day_loss_max_bp: null }, { id: 'dead0000-0000-4000-8000-000000000000' })).status).toBe(404)
    expect((await put({ risk_per_trade_bp: 50, day_loss_max_bp: null }, { symbol: 'EURUSD' })).status).toBe(404)
    expect(tableNow()).toBe(table)
  })

  it('refuses a write another site sends, before it reaches the route (C16)', async () => {
    const table = tableNow()
    expect((await put({ risk_per_trade_bp: 50, day_loss_max_bp: null }, { headers: { 'sec-fetch-site': 'cross-site' } })).status).toBe(403)
    expect(tableNow()).toBe(table)
  })
})
