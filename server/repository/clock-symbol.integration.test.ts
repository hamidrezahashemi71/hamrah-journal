import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from './accounts.ts'
import { BY_OWNER } from './card-revisions.ts'
import { createCard } from './cards.ts'
import { clockSymbolFor } from './clock-symbol.ts'
import { deleteCard } from './deleted-cards.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **The symbol a no-deal read samples the clock from** (WRAP-3-LIVE item 4, D-764; data-integrity-reviewer's NOTE 3):
 * the newest live card's, by its instant; else the account's first instrument by name; else none.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const trade = (accountId: string, occurredAt: string, symbol: string) =>
  createCard(temp.db, makeCard(accountId, { kind: 'TRADE', day: occurredAt.slice(0, 10), occurred_at: occurredAt, symbol }), BY_OWNER)

describe('clockSymbolFor', () => {
  it('is the newest card’s symbol by its instant — not by its text, when two offsets differ', () => {
    const account = createAccount(temp.db, makeAccount())
    // 12:00 at +03:30 is 08:30 UTC; 10:00 at +00:00 is 10:00 UTC — the later instant, though it sorts first as text.
    trade(account.id, '2026-10-06T12:00:00+03:30', 'XAUUSD')
    trade(account.id, '2026-10-06T10:00:00+00:00', 'US30')
    expect(clockSymbolFor(temp.db, account.id)).toBe('US30')
  })

  it('passes over a deleted card', () => {
    const account = createAccount(temp.db, makeAccount())
    trade(account.id, '2026-10-05T12:00:00+03:30', 'XAUUSD')
    const newest = trade(account.id, '2026-10-06T12:00:00+03:30', 'US30')
    deleteCard(temp.db, newest.id, '2026-10-06T13:00:00+03:30')
    expect(clockSymbolFor(temp.db, account.id)).toBe('XAUUSD')
  })

  it('is the first instrument by name on an account with no card that names one, and null with neither', () => {
    const account = createAccount(temp.db, makeAccount())
    const names = (temp.db.prepare('SELECT symbol FROM instruments WHERE account_id = ? ORDER BY symbol').all(account.id) as { symbol: string }[]).map((row) => row.symbol)
    expect(clockSymbolFor(temp.db, account.id)).toBe(names[0] ?? null)
    temp.db.prepare('DELETE FROM instruments WHERE account_id = ?').run(account.id)
    expect(clockSymbolFor(temp.db, account.id)).toBeNull()
  })
})
