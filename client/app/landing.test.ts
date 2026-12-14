import { describe, expect, it } from 'vitest'

import type { Account } from '../../shared/schemas/account.ts'
import { land, LAST_ACCOUNT_STORAGE_KEY, landingAccount, readLastAccount, writeLastAccount, type Landing } from './landing.ts'
import type { Route } from './routes.ts'

/** Where an empty hash lands (UX-1 item 4, D-365). Pure: the storage is handed in, the accounts are plain rows. */

const account = (id: string, archived_at: string | null = null): Account => ({ id, archived_at }) as Account
const ALPARI = account('alpari')
const DEMO = account('demo')
const OLD = account('old', '2026-10-09T01:20:00+03:30')

describe('landingAccount', () => {
  it('lands on the account used last, not the oldest', () => {
    expect(landingAccount([ALPARI, DEMO], 'demo')).toBe(DEMO)
  })

  it('lands on the first listed when nothing is remembered, or the remembered one is gone', () => {
    expect(landingAccount([ALPARI, DEMO], null)).toBe(ALPARI)
    expect(landingAccount([ALPARI, DEMO], 'deleted-since')).toBe(ALPARI)
  })

  it('never lands on an archived account — not even the last one used — and skips it as the first', () => {
    expect(landingAccount([OLD, DEMO], 'old')).toBe(DEMO)
    expect(landingAccount([OLD, DEMO], null)).toBe(DEMO)
  })

  it('lands nowhere when every account is archived, or there are none', () => {
    expect(landingAccount([OLD], 'old')).toBeNull()
    expect(landingAccount([], null)).toBeNull()
  })
})

describe('the stored account', () => {
  it('reads what was written, under its own key', () => {
    const store = new Map<string, string>()
    const storage = () => ({ getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } })
    writeLastAccount(storage, 'demo')
    expect([...store.keys()]).toEqual([LAST_ACCOUNT_STORAGE_KEY])
    expect(readLastAccount(storage)).toBe('demo')
  })

  it('reads nothing, and writes nothing, when the browser refuses — without throwing', () => {
    const refusing = () => { throw new Error('SecurityError') }
    expect(readLastAccount(refusing)).toBeNull()
    expect(() => { writeLastAccount(refusing, 'demo') }).not.toThrow()
    expect(readLastAccount(() => ({ getItem: () => '' }))).toBeNull()
  })
})

/**
 * **The answer that comes late** (D-1183; the gate of 2026-12-14 16:45, `day-results.spec.ts`: an address opened right after
 * `/` was moved to today by it). The address and the read are this test's, so "meanwhile" is a line of it.
 */
describe('an empty address landing on the journal', () => {
  const TODAY: Route = { name: 'month', accountId: 'demo', month: '2026-12', day: '2026-12-14' }

  function at(hash: string) {
    const page = { hash, went: [] as Route[], reads: 0, answer: (() => undefined) as (listed: readonly Account[]) => void, fail: (): void => undefined }
    const left = new AbortController()
    const landing: Landing = {
      hash: () => page.hash,
      accounts: () => { page.reads += 1; return new Promise((resolve, reject) => { page.answer = resolve; page.fail = () => { reject(new Error('no server')) } }) },
      lastId: () => 'demo', today: () => '2026-12-14', left: left.signal, go: (route) => { page.went.push(route) },
    }
    return { page, left, landing }
  }

  it.each(['', '#/'])('goes to the last account, today (%j)', async (hash) => {
    const { page, landing } = at(hash)
    const done = land(landing)
    page.answer([ALPARI, DEMO])
    await done
    expect(page.went).toEqual([TODAY])
  })

  it('leaves him where he went meanwhile, whether the accounts answer or fail', async () => {
    for (const end of ['answer', 'fail'] as const) {
      const { page, landing } = at('#/')
      const done = land(landing)
      page.hash = '#/accounts/demo/2026-12?day=2026-12-13'
      if (end === 'answer') page.answer([DEMO])
      else page.fail()
      await done
      expect(page.went, end).toEqual([])
    }
  })

  it('reads nothing on an address that names a place', async () => {
    const { page, landing } = at('#/lessons')
    await land(landing)
    expect([page.reads, page.went]).toEqual([0, []])
  })

  it('shows the accounts screen, which says the error, when they cannot be read', async () => {
    const { page, landing } = at('')
    const done = land(landing)
    page.fail()
    await done
    expect(page.went).toEqual([{ name: 'accounts' }])
  })

  it('moves nothing from a page that is gone: its dropped read is no failure', async () => {
    const { page, left, landing } = at('')
    const done = land(landing)
    left.abort()
    page.fail()
    await done
    expect(page.went).toEqual([])
  })
})
