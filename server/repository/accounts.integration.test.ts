import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  countAccountChildren,
  createAccount,
  deleteAccount,
  getAccount,
  listAccounts,
  updateAccount,
} from './accounts.ts'
import { createCardImage } from './card-images.ts'
import { createCard } from './cards.ts'
import { makeAccount, makeCard, makeImage } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

describe('createAccount / getAccount', () => {
  it('round-trips every column unchanged', () => {
    const account = makeAccount()
    createAccount(temp.db, account)
    expect(getAccount(temp.db, account.id)).toEqual(account)
  })

  it('keeps money as an exact integer, not a float', () => {
    const account = makeAccount({ initial_balance_minor: 1_000_033 })
    createAccount(temp.db, account)
    const stored = getAccount(temp.db, account.id)
    expect(stored?.initial_balance_minor).toBe(1_000_033)
    expect(Number.isInteger(stored?.initial_balance_minor)).toBe(true)
  })

  it('returns null for an id that does not exist', () => {
    expect(getAccount(temp.db, makeAccount().id)).toBeNull()
  })

  it('rejects an account_type the CHECK constraint forbids', () => {
    // Bypassing the Zod layer on purpose: this proves the constraint is in the file that ran.
    expect(() =>
      temp.db
        .prepare(
          `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on,
                                 initial_balance_minor, created_at, updated_at)
           VALUES ('x', 'n', 'REAL', 'b', 'USD', '2026-09-01', 0, 'now', 'now')`,
        )
        .run(),
    ).toThrow(/CHECK/)
  })
})

describe('listAccounts', () => {
  it('returns them oldest first', () => {
    const first = makeAccount({ created_at: '2026-09-01T09:00:00+03:30', name: 'First' })
    const second = makeAccount({ created_at: '2026-09-02T09:00:00+03:30', name: 'Second' })
    createAccount(temp.db, second)
    createAccount(temp.db, first)

    expect(listAccounts(temp.db).map((account) => account.name)).toEqual(['First', 'Second'])
  })

  it('is empty on a fresh database', () => {
    expect(listAccounts(temp.db)).toEqual([])
  })
})

describe('updateAccount', () => {
  it('changes only the given fields and stamps updated_at', () => {
    const account = makeAccount()
    createAccount(temp.db, account)

    const updated = updateAccount(
      temp.db,
      account.id,
      { broker: 'Pepperstone' },
      '2026-09-10T08:00:00+03:30',
    )

    expect(updated?.broker).toBe('Pepperstone')
    expect(updated?.name).toBe(account.name)
    expect(updated?.updated_at).toBe('2026-09-10T08:00:00+03:30')
    expect(updated?.created_at).toBe(account.created_at)
  })

  it('rejects a patch that would make the row invalid, leaving the row untouched', () => {
    const account = makeAccount()
    createAccount(temp.db, account)

    expect(() =>
      updateAccount(temp.db, account.id, { initial_balance_minor: 1.5 }, account.updated_at),
    ).toThrow()
    expect(getAccount(temp.db, account.id)).toEqual(account)
  })

  it('returns null for an account that does not exist', () => {
    expect(updateAccount(temp.db, makeAccount().id, { broker: 'x' }, '2026-09-10T08:00:00+03:30')).toBeNull()
  })
})

describe('countAccountChildren', () => {
  it('counts cards and their images, and nothing from another account', () => {
    const mine = makeAccount()
    const theirs = makeAccount()
    createAccount(temp.db, mine)
    createAccount(temp.db, theirs)

    const cardA = makeCard(mine.id)
    const cardB = makeCard(mine.id)
    createCard(temp.db, cardA)
    createCard(temp.db, cardB)
    createCardImage(temp.db, makeImage(cardA.id))
    createCardImage(temp.db, makeImage(cardA.id, { sort_index: 1 }))
    createCardImage(temp.db, makeImage(cardB.id))

    const otherCard = makeCard(theirs.id)
    createCard(temp.db, otherCard)
    createCardImage(temp.db, makeImage(otherCard.id))

    expect(countAccountChildren(temp.db, mine.id)).toEqual({ cards: 2, images: 3 })
  })

  it('reports zeroes for an account with nothing under it', () => {
    const account = makeAccount()
    createAccount(temp.db, account)
    expect(countAccountChildren(temp.db, account.id)).toEqual({ cards: 0, images: 0 })
  })
})

describe('deleteAccount', () => {
  it('returns null for an account that does not exist, and deletes nothing', () => {
    const account = makeAccount()
    createAccount(temp.db, account)

    expect(deleteAccount(temp.db, temp.mediaRoot, makeAccount().id)).toBeNull()
    expect(getAccount(temp.db, account.id)).not.toBeNull()
  })
})
