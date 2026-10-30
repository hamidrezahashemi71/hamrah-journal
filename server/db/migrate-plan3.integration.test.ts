import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount, listAccounts } from '../repository/accounts.ts'
import { insertCardBefore0051 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCard, makeResultCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0051 against a journal that already has plans, trades and settings in it** (PLAN-3, D-835…D-839), and
 * the new columns' guarantees at the table: raw SQL for every CHECK, because a restore inserts rows directly.
 *
 * Red-proofs, each against this file alone: `grade_only_on_a_plan_or_trade` widened to any kind; the both-or-neither
 * CHECK on the invalidation level removed; a factor's DEFAULT changed from 100 — each turned a case below red.
 */
const MIGRATION = '0051_plan3.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const CARD_ADDED = {
  grade: null, plan_sources: null, invalidation_kind: null, invalidation_level_scaled: null, at_1r_action: null, leg2_condition: null, exit_by_minute: null,
}
const SETTINGS_ADDED = ['stop_atr_sp2l_hundredths', 'stop_atr_blsh_hundredths', 'stop_atr_trend_hundredths', 'entry_far_atr_hundredths'] as const

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0051-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0050.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal) // XAUUSD on every account, as a journal at 0050 holds it for his plans
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

describe('0051 on a journal that already exists', () => {
  it('is the one after 0050', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0050_basis_zero_rows.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0050_basis_zero_rows.sql')
  })

  /** His journal at 0050: a typed plan, a trade from it, a result — each kept exactly, the seven columns blank. */
  it('keeps every card exactly and adds the seven columns blank', () => {
    const account = createAccount(journal, makeAccount({ name: 'Alpari 25K', account_type: 'DEMO', mt5_account_number: 53_238_766 }))
    const plan = insertCardBefore0051(journal, makeCard(account.id, { kind: 'PLAN', body: 'sell 4176', ...POSITION, direction: 'SHORT', stop_price_scaled: 440_354, target_price_scaled: 438_941 }))
    insertCardBefore0051(journal, makeTradeCard(account.id, { from_plan_card_id: plan.id }))
    insertCardBefore0051(journal, makeResultCard(account.id))
    const cards = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM cards ORDER BY id').all() as Record<string, unknown>[]
    const before = cards()
    const accounts = listAccounts(journal)

    apply()

    expect(cards()).toEqual(before.map((row) => ({ ...row, ...CARD_ADDED })))
    expect(listAccounts(journal)).toEqual(accounts)
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  /** One default, two places: the SQL's DEFAULT and `DEFAULT_GUARD_SETTINGS` say the same thing (k = 1.00, K = 0.50). */
  it('gives an existing settings row exactly what an account with no row is guarded by', () => {
    const saved = createAccount(journal, makeAccount())
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(saved.id, INSTANT)
    apply()

    const row = journal.prepare(`SELECT ${SETTINGS_ADDED.join(', ')} FROM account_guard_settings WHERE account_id = ?`).get(saved.id)
    expect(row).toEqual(Object.fromEntries(SETTINGS_ADDED.map((key) => [key, DEFAULT_GUARD_SETTINGS[key]])))
    expect(row).toEqual({ stop_atr_sp2l_hundredths: 100, stop_atr_blsh_hundredths: 100, stop_atr_trend_hundredths: 100, entry_far_atr_hundredths: 50 })
  })
})

describe('the seven card columns, at the table', () => {
  let accountId: string
  beforeEach(() => {
    accountId = createAccount(temp.db, makeAccount()).id
  })
  /** A whole row of `card`'s shape — a plan, a trade or a note — with `more` over it, the way a restore inserts. */
  const insert = (card: () => Record<string, unknown>, more: Record<string, unknown>) => () => {
    const row = { ...card(), ...more }
    const columns = Object.keys(row)
    temp.db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  }
  const plan = (more: Record<string, unknown>) => insert(() => makeCard(accountId, { kind: 'PLAN', timeframe: null }), more)
  const trade = (more: Record<string, unknown>) => insert(() => makeTradeCard(accountId), more)
  const note = (more: Record<string, unknown>) => insert(() => makeCard(accountId, { kind: 'NOTE', timeframe: null }), more)
  const RULES = { invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 417_660, at_1r_action: 'BREAKEVEN', leg2_condition: 'NONE', exit_by_minute: 1170 }

  it('takes a grade on a plan and a trade only, and only A, B or C', () => {
    expect(plan({ grade: 'A' })).not.toThrow()
    expect(trade({ grade: 'C' })).not.toThrow()
    expect(note({ grade: 'B' })).toThrow(refusedBy('grade_only_on_a_plan_or_trade'))
    for (const value of ['D', 'a', '']) expect(plan({ grade: value })).toThrow(refusedBy('grade_is_known'))
  })

  it('takes a derivation on a plan only, and only as a JSON object', () => {
    expect(plan({ plan_sources: '{"family":"BLSH"}' })).not.toThrow()
    expect(trade({ plan_sources: '{}' })).toThrow(refusedBy('plan_sources_only_on_a_plan'))
    for (const value of ['[]', 'not json', '"x"']) expect(plan({ plan_sources: value })).toThrow(refusedBy('plan_sources_is_an_object'))
  })

  it('takes the five rules on a plan only, each from its list, the invalidation with its level', () => {
    expect(plan(RULES)).not.toThrow()
    expect(plan({ ...RULES, invalidation_kind: 'TRADES_BEYOND', at_1r_action: 'PARTIAL_BREAKEVEN', leg2_condition: 'FRESH_M5_SIGNAL', exit_by_minute: 0 })).not.toThrow()
    expect(trade({ at_1r_action: 'BREAKEVEN' })).toThrow(refusedBy('at_1r_only_on_a_plan'))
    expect(trade({ leg2_condition: 'NONE' })).toThrow(refusedBy('leg2_only_on_a_plan'))
    expect(trade({ exit_by_minute: 600 })).toThrow(refusedBy('exit_by_only_on_a_plan'))
    expect(trade({ invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 1 })).toThrow(refusedBy('invalidation_only_on_a_plan'))
    expect(plan({ ...RULES, invalidation_kind: 'M5_CLOSE' })).toThrow(refusedBy('invalidation_kind_is_known'))
    expect(plan({ ...RULES, at_1r_action: 'CLOSE' })).toThrow(refusedBy('at_1r_action_is_known'))
    expect(plan({ ...RULES, leg2_condition: 'ALWAYS' })).toThrow(refusedBy('leg2_condition_is_known'))
  })

  it('takes an invalidation and its level together or neither, the level a positive integer, the minute 0…1439', () => {
    expect(plan({ invalidation_kind: 'M5_CLOSE_BEYOND' })).toThrow(refusedBy('invalidation_level_goes_with_its_kind'))
    expect(plan({ invalidation_level_scaled: 417_660 })).toThrow(refusedBy('invalidation_level_goes_with_its_kind'))
    for (const level of [0, -5, 4176.6]) expect(plan({ ...RULES, invalidation_level_scaled: level })).toThrow(refusedBy('invalidation_level_is_a_price'))
    for (const minute of [-1, 1440, 600.5]) expect(plan({ ...RULES, exit_by_minute: minute })).toThrow(refusedBy('exit_by_is_a_minute_of_the_day'))
  })
})

describe('the four factors, at the table', () => {
  const setting = (column: string, value: unknown) => () =>
    temp.db.prepare(`INSERT INTO account_guard_settings (account_id, ${column}, updated_at) VALUES (?, ?, ?)`).run(createAccount(temp.db, makeAccount()).id, value, INSTANT)

  it.each([
    ['stop_atr_sp2l_hundredths', 'stop_atr_sp2l_in_range'],
    ['stop_atr_blsh_hundredths', 'stop_atr_blsh_in_range'],
    ['stop_atr_trend_hundredths', 'stop_atr_trend_in_range'],
    ['entry_far_atr_hundredths', 'entry_far_atr_in_range'],
  ])('%s takes 0.10…5.00 ATR in whole hundredths', (column, constraint) => {
    expect(setting(column, 10)).not.toThrow()
    expect(setting(column, 500)).not.toThrow()
    for (const value of [9, 501, 150.5, null]) expect(setting(column, value)).toThrow(value === null ? /NOT NULL constraint failed/ : refusedBy(constraint))
  })
})
