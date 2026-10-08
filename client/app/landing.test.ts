import { describe, expect, it } from 'vitest'

import type { Account } from '../../shared/schemas/account.ts'
import { LAST_ACCOUNT_STORAGE_KEY, landingAccount, readLastAccount, writeLastAccount } from './landing.ts'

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
