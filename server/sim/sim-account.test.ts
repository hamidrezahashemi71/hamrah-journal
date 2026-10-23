import { describe, expect, it } from 'vitest'

import { makeAccount } from '../test-support/fixtures.ts'
import { simAccountStep } from './sim-account.ts'

/** What the simulator's journal does with its accounts at start (F2, D-741): one decision per shape of the table. */
const LOGIN = 10_000_001
const sim = (overrides: Parameters<typeof makeAccount>[0] = {}): ReturnType<typeof makeAccount> => makeAccount({ account_type: 'SIM', ...overrides })

describe('simAccountStep', () => {
  it('creates the account when the simulator holds none', () => {
    expect(simAccountStep([], LOGIN, 'USD')).toEqual({ step: 'create' })
  })

  it('is ready when a SIM account is bound to the login — archived too, which is his to put back', () => {
    expect(simAccountStep([sim({ mt5_account_number: LOGIN })], LOGIN, 'USD')).toEqual({ step: 'ready' })
    expect(simAccountStep([sim({ mt5_account_number: LOGIN, archived_at: '2026-10-22T10:00:00+03:30' })], LOGIN, 'USD')).toEqual({ step: 'ready' })
  })

  it('binds the one unbound SIM account — his hand-made one', () => {
    const his = sim({ mt5_account_number: null })
    expect(simAccountStep([his], LOGIN, 'USD')).toEqual({ step: 'link', id: his.id })
  })

  it('leaves the table alone when the choice is not one: two unbound, one archived, one bound to another login, or one in another currency', () => {
    for (const accounts of [
      [sim(), sim()],
      [sim({ archived_at: '2026-10-22T10:00:00+03:30' })],
      [sim({ mt5_account_number: 20_000_002 })],
      [sim({ currency: 'EUR' })],
    ]) {
      expect(simAccountStep(accounts, LOGIN, 'USD')).toMatchObject({ step: 'leave' })
    }
  })
})
