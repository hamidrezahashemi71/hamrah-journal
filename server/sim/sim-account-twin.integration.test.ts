import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount, getAccount } from '../repository/accounts.ts'
import { addSimPlayer } from '../repository/sim-players.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import { ensureSimAccount } from './sim-account.ts'

/**
 * **The simulator's start never binds the player's twin, nor counts it as one of his** (SIM-4): a twin is bound to the
 * player's own login, so it is never "the one unbound SIM account" — and with it in the table, his unbound account is
 * still the one bound to the replay's login, as it was before the twin existed (F2, D-741).
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const LOGIN = SNAPSHOT.account.number
const terminal = { url: 'http://127.0.0.1:9', read: () => Promise.resolve({ state: 'present', snapshot: SNAPSHOT }) } as unknown as TerminalSource

describe('ensureSimAccount, with a twin in the table', () => {
  it('binds his one unbound SIM account to the replay\'s login, and leaves the twin as it is', async () => {
    const his = createAccount(temp.db, makeAccount({ name: 'Sim', account_type: 'SIM', mt5_account_number: null, currency: 'USD' })).id
    const twin = createAccount(temp.db, makeAccount({ name: 'Mechanical · Sim', account_type: 'SIM', mt5_account_number: LOGIN + 500_000, currency: 'USD' })).id
    addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: his, is_on: false, switched_at: INSTANT, created_at: INSTANT })
    await ensureSimAccount(temp.db, 'SIM', terminal, new Date(), () => crypto.randomUUID())
    expect(getAccount(temp.db, his)?.mt5_account_number).toBe(LOGIN)
    expect(getAccount(temp.db, twin)?.mt5_account_number).toBe(LOGIN + 500_000)
  })
})
