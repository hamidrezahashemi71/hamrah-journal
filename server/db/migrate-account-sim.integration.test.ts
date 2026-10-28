import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0045 — the first rebuild of `accounts` — against a journal that already holds accounts, cards and the
 * tables that reference them** (SIM-1, SIM-D1, D-737). Every row survives exactly, every reference still names
 * `accounts`, the cascades still fire, the one index still holds, and the CHECK admits SIM and nothing else new.
 */
const MIGRATION = '0045_account_sim.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0045-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0044.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}
const insertRaw = (overrides: Record<string, unknown>): void => {
  const row: Record<string, unknown> = {
    id: 'raw', name: 'Raw', account_type: 'DEMO', broker: 'B', currency: 'USD', opened_on: '2026-10-23',
    initial_balance_minor: 100_000, created_at: INSTANT, updated_at: INSTANT, ...overrides,
  }
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO accounts (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`).run(...Object.values(row))
}

describe('0045 on a journal that already exists', () => {
  it('is the one after 0044', () => {
    expect(BEFORE.at(-1)).toBe('0044_exec1.sql')
  })

  it('keeps every account — every column, in its place — and every card, and leaves no reference broken', () => {
    const prop = createAccount(journal, makeAccount({ name: 'FeneFX', account_type: 'PROP', mt5_account_number: 96_440, risk_pct_max_bp: 50, daily_loss_max_bp: 400 }))
    const archived = createAccount(journal, makeAccount({ name: 'Alpari', account_type: 'DEMO', mt5_account_number: 53_196_379 }))
    journal.prepare('UPDATE accounts SET archived_at = ? WHERE id = ?').run(INSTANT, archived.id)
    createCard(journal, makeCard(prop.id), BY_OWNER)
    const rows = (): unknown[] => journal.prepare('SELECT * FROM accounts ORDER BY id').all()
    const cards = (): unknown[] => journal.prepare('SELECT * FROM cards ORDER BY id').all()
    const [beforeRows, beforeCards, beforeList] = [rows(), cards(), listAccounts(journal)]

    apply()

    expect(rows()).toEqual(beforeRows)
    expect(cards()).toEqual(beforeCards)
    expect(listAccounts(journal)).toEqual(beforeList)
    expect(journal.pragma('foreign_key_check')).toEqual([])
    const schema = (journal.prepare("SELECT group_concat(sql, ' ') AS sql FROM sqlite_master").get() as { sql: string }).sql
    expect(schema).not.toMatch(/accounts_new|accounts_old/)
    expect(schema).toMatch(/account_type IN \('DEMO','LIVE','PROP','SIM'\)/)
  })

  it('still cascades an account’s delete to everything beneath it', () => {
    const account = createAccount(journal, makeAccount())
    createCard(journal, makeCard(account.id), BY_OWNER)
    apply()
    // The account's delete is today's code, which counts tables added after 0045 (0047's waiting list): the journal is
    // brought to today's schema first, as `pnpm db:migrate` would bring his.
    const after = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file > MIGRATION).sort()
    for (const file of after) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    expect(migrateDeliberately(journal, scratch)).toEqual(after)
    expect(deleteAccount(journal, temp.mediaRoot, account.id)).toMatchObject({ cards: 1 })
    expect(journal.prepare('SELECT COUNT(*) AS n FROM cards').get()).toEqual({ n: 0 })
  })

  it('admits SIM, and only SIM is new', () => {
    apply()
    insertRaw({ id: 'sim', account_type: 'SIM' })
    expect(() => { insertRaw({ id: 'real', account_type: 'REAL' }) }).toThrow(/CHECK constraint failed/)
    expect(() => { insertRaw({ id: 'lower', account_type: 'sim' }) }).toThrow(/CHECK constraint failed/)
  })

  it('keeps every other column’s rule: the CHECKs, the DEFAULT, the one login per account', () => {
    apply()
    for (const [column, value] of [['risk_pct_max_bp', 0], ['rr_min_hundredths', 0], ['daily_loss_max_bp', 10_001], ['mt5_account_number', 0], ['archived_at', '2026-10-23']] as const) {
      expect(() => { insertRaw({ id: column, [column]: value }) }, column).toThrow(/CHECK constraint failed/)
    }
    journal.prepare("INSERT INTO accounts (id, name, account_type, broker, opened_on, initial_balance_minor, created_at, updated_at) VALUES ('d', 'D', 'SIM', 'B', '2026-10-23', 1, ?, ?)").run(INSTANT, INSTANT)
    expect(journal.prepare("SELECT currency FROM accounts WHERE id = 'd'").get()).toEqual({ currency: 'USD' })
    insertRaw({ id: 'one', mt5_account_number: 10_000_001 })
    expect(() => { insertRaw({ id: 'two', mt5_account_number: 10_000_001 }) }).toThrow(/UNIQUE constraint failed/)
  })
})
