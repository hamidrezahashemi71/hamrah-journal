import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { listAccounts } from '../repository/accounts.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **An account is written only with a type its journal takes** (SIM-D2, D-737; data-integrity-reviewer's MAJOR 2):
 * his journal — `createApp`'s default — refuses SIM on a create and on an edit, storing nothing, because a SIM account
 * in his journal is a journal that refuses to start at his next logon (SIM-D7). The simulator takes only SIM.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const appOf = (instance?: 'WORK' | 'SIM') => createApp({
  db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, ...(instance === undefined ? {} : { instance }),
})
const send = (app: ReturnType<typeof appOf>, method: 'POST' | 'PATCH', path: string, body: object): Promise<Response> =>
  Promise.resolve(app.request(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
const ACCOUNT = { name: 'A', broker: 'B', currency: 'USD', opened_on: '2026-10-23', initial_balance_minor: 1_000_000 }

describe('the account types each journal writes', () => {
  it('his journal refuses a SIM account by name, and stores nothing', async () => {
    const answer = await send(appOf(), 'POST', '/api/accounts', { ...ACCOUNT, account_type: 'SIM' })
    expect(answer.status).toBe(409)
    expect(await answer.json()).toEqual({ refused: 'account-type', allowed: ['DEMO', 'LIVE', 'PROP'] })
    expect(listAccounts(temp.db)).toEqual([])
  })

  it('his journal refuses turning an account into a SIM one, and leaves it as it was', async () => {
    const app = appOf()
    const created = await send(app, 'POST', '/api/accounts', { ...ACCOUNT, account_type: 'PROP' })
    expect(created.status).toBe(201)
    const { id } = (await created.json()) as { id: string }
    expect((await send(app, 'PATCH', `/api/accounts/${id}`, { account_type: 'SIM' })).status).toBe(409)
    expect(listAccounts(temp.db).map((account) => account.account_type)).toEqual(['PROP'])
    expect((await send(app, 'PATCH', `/api/accounts/${id}`, { name: 'Renamed' })).status).toBe(200)
  })

  it('the simulator takes SIM and only SIM', async () => {
    const app = appOf('SIM')
    expect((await send(app, 'POST', '/api/accounts', { ...ACCOUNT, account_type: 'DEMO' })).status).toBe(409)
    expect((await send(app, 'POST', '/api/accounts', { ...ACCOUNT, account_type: 'SIM' })).status).toBe(201)
  })
})
