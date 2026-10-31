import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { BrokerSpec } from '../../shared/schemas/instrument-spec.ts'
import { createAccount } from '../repository/accounts.ts'
import { defineInstrument, definitionRow } from '../repository/define-instrument.ts'
import { listInstruments } from '../repository/instruments.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { createInstrumentAuto } from '../terminal/instrument-auto.ts'
import { checklistRoutes, type ChecklistAnswer } from './terminal-checklist.ts'

/**
 * **«آیا همه‌چیز وصل است؟», read** (TERM-1 item 3, D-833): which account the terminal is on and which the page was
 * opened for, the recorder's heartbeat, the account's instruments — after the journal confirmed what it could.
 * **It writes nothing else**: a read with nothing to confirm leaves the journal as it was, and two reads write once.
 * Red-proof, against this file alone: the page's `?account=` taken for the terminal's account — the first case red.
 */
const LOGIN = 53_238_766
const NOW = new Date('2026-10-30T16:49:00+03:30')
const SPEC: BrokerSpec = {
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 1_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
  currency_profit: 'USD', account_currency: 'USD', account_login: LOGIN, server: 'Alpari-MT5-Demo', tick_value_symmetric: true,
}
const FILL = { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 }
const HISTORY: DealsSnapshot = { ...DEALS, account: { ...DEALS.account, number: LOGIN, server: 'Alpari-MT5-Demo' }, deals: [] }

let temp: TempDb
let histories: number
let heartbeat: string | null
const terminal: TerminalSource = {
  url: 'http://127.0.0.1:1',
  read: () => Promise.resolve({ state: 'present', snapshot: { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: LOGIN } } }),
  readSpecification: () => Promise.resolve({ state: 'present', spec: SPEC }),
  readDeals: () => Promise.resolve({ state: 'present', snapshot: HISTORY }),
  readHistory: () => { histories += 1; return Promise.resolve({ state: 'present', snapshot: HISTORY }) },
}

beforeEach(() => {
  temp = makeTempDb('none')
  histories = 0
  heartbeat = `v1,${String(Math.floor(NOW.getTime() / 1000) - 4)}\n`
})
afterEach(() => {
  temp.cleanup()
})

const routes = (instance: 'WORK' | 'SIM' = 'WORK') => checklistRoutes({ db: temp.db, terminal, auto: createInstrumentAuto({ db: temp.db, terminal }), files: { read: () => heartbeat }, now: () => NOW, instance })
const read = async (app: ReturnType<typeof routes>, query = ''): Promise<ChecklistAnswer> => (await app.request(`/${query}`)).json() as Promise<ChecklistAnswer>
const journalState = () => JSON.stringify([temp.db.prepare('SELECT * FROM instruments ORDER BY account_id, symbol').all(), temp.db.prepare('SELECT * FROM accounts ORDER BY id').all()])

describe('the checklist’s read', () => {
  it('names the account the terminal is on, and the one the page was opened for', async () => {
    const fresh = createAccount(temp.db, makeAccount({ name: 'Alpari-25K-FeneFX-2step', mt5_account_number: LOGIN }))
    const other = createAccount(temp.db, makeAccount({ name: 'FeneFx-96440-10K', mt5_account_number: 96_440 }))
    const answer = await read(routes(), `?account=${other.id}`)
    expect(answer.bound).toMatchObject({ id: fresh.id, name: 'Alpari-25K-FeneFX-2step', mt5_account_number: LOGIN })
    expect(answer.asked).toMatchObject({ id: other.id, name: 'FeneFx-96440-10K' })
    expect(answer.recorder).toEqual({ state: 'answering', seen_unix: Math.floor(NOW.getTime() / 1000) - 4 })
    expect(answer.proving_minor).toBe(100)
  })

  it('says a recorder never seen, and reads no deals for a login linked to no account', async () => {
    heartbeat = null
    const answer = await read(routes())
    expect(answer.bound).toBeNull()
    expect(answer.recorder).toEqual({ state: 'never', seen_unix: null })
    expect(histories).toBe(0)
  })

  it('writes nothing when there is nothing to confirm', async () => {
    createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
    const before = journalState()
    expect((await read(routes())).auto).toEqual({ confirmed: [], questions: [], refused: [] })
    expect(journalState()).toBe(before)
  })

  it('confirms by itself what another login of the server proved — and two reads in a row write once', async () => {
    const fresh = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
    const old = createAccount(temp.db, makeAccount({ mt5_account_number: 53_196_379 }))
    defineInstrument(temp.db, definitionRow(old.id, 'XAUUSD', { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }, FILL, { ...SPEC, account_login: 53_196_379 }, '2026-10-29T12:00:00+03:30'))
    const app = routes()
    const first = await read(app)
    expect(first.auto.confirmed).toEqual([{ symbol: 'XAUUSD', ticket: 'POSITION:385735537', from_login: 53_196_379, how: 'server' }])
    expect(first.instruments.map((row) => row.symbol)).toEqual(['XAUUSD'])
    const after = journalState()
    expect((await read(app)).auto.confirmed).toEqual([])
    expect(journalState()).toBe(after)
    expect(listInstruments(temp.db, fresh.id)).toHaveLength(1)
  })

  it('takes «بله» for a deal, and refuses an account that does not exist', async () => {
    const fresh = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
    const post = (account: string) => routes().request('/set-aside', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ account, ticket: 'POSITION:395300000' }) })
    expect((await post(fresh.id)).status).toBe(204)
    expect((await post('7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f')).status).toBe(404)
  })
})
