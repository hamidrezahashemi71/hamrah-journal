import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount, listAccounts } from '../repository/accounts.ts'
import { INSTANT, makeAccount, makeCard, makeResultCard, testId } from '../test-support/fixtures.ts'
import { cardBefore0043 } from '../test-support/cards-before-0026.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0043 against a journal that already has cards, results and guard settings in it** (GREEN-3, D-682…),
 * and the new columns' and table's own guarantees held at the table: raw SQL for every CHECK, because a restore inserts
 * rows directly. MetaTrader's `exit_reason` is the one thing the brief singles out: every legacy row keeps its value.
 */
const MIGRATION = '0043_green3.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const CARD_ADDED = { entry_type: null, exit_why: null, missed_at: null, hypo_outcome: null, hypo_at: null }
const SETTINGS_ADDED = ['first_touch_warning', 'missed_urge_minutes'] as const

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0043-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0042.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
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

/** A card as a journal at 0042 holds it — without the five columns that do not exist there yet. */
function insertLegacy(db: Db, card: object): void {
  const row = cardBefore0043(card)
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

describe('0043 on a journal that already exists', () => {
  it('is the one after 0042', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0042_prop_challenge.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0042_prop_challenge.sql')
  })

  /** His journal at 0042: a plan, three synced results — STOP, TARGET, OTHER — and one he typed with no reason. */
  it('keeps every card exactly, every exit_reason as MetaTrader said it, and adds the five columns blank', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', account_type: 'PROP', mt5_account_number: 96_440 }))
    insertLegacy(journal, makeCard(account.id, { kind: 'PLAN', body: '10:28 sell' }))
    for (const [ticket, reason] of [['DEAL:1', 'STOP'], ['DEAL:2', 'TARGET'], ['DEAL:3', 'OTHER']] as const) {
      insertLegacy(journal, makeResultCard(account.id, { mt5_ticket: ticket, exit_reason: reason, exit_price_scaled: 416_098, exit_price_scale: 100 }))
    }
    insertLegacy(journal, makeResultCard(account.id))
    const cards = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM cards ORDER BY id').all() as Record<string, unknown>[]
    const before = cards()
    const accounts = listAccounts(journal)

    apply()

    expect(cards()).toEqual(before.map((row) => ({ ...row, ...CARD_ADDED })))
    expect(cards().filter((row) => row.profit_minor !== null) // the four results: only a result carries money
      .map((row) => row.exit_reason).sort()).toEqual(['OTHER', 'STOP', 'TARGET', null])
    expect(listAccounts(journal)).toEqual(accounts)
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  /** One default, two places: the SQL's DEFAULT and `DEFAULT_GUARD_SETTINGS` must say the same thing. */
  it('gives an existing settings row exactly what an account with no row is guarded by', () => {
    const saved = createAccount(journal, makeAccount())
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(saved.id, INSTANT)
    apply()

    const row = journal.prepare(`SELECT ${SETTINGS_ADDED.join(', ')} FROM account_guard_settings WHERE account_id = ?`).get(saved.id)
    expect(row).toEqual(Object.fromEntries(SETTINGS_ADDED.map((key) => [key, DEFAULT_GUARD_SETTINGS[key]])))
  })
})

describe('the new card columns, at the table', () => {
  let accountId: string
  beforeEach(() => {
    accountId = createAccount(temp.db, makeAccount()).id
  })
  const plan = (more: Record<string, unknown> = {}) => () => insertRow(temp.db, { ...makeCard(accountId, { kind: 'PLAN' }), ...more })
  const result = (more: Record<string, unknown> = {}) => () => insertRow(temp.db, { ...makeResultCard(accountId), ...more })
  const note = (more: Record<string, unknown>) => () => insertRow(temp.db, { ...makeCard(accountId, { kind: 'NOTE', timeframe: null }), ...more })
  const MISSED = '2026-10-21T07:05:00.000Z'

  it('takes an entry type on a plan only, and only the eight', () => {
    expect(plan({ entry_type: 'SP2L_E1' })).not.toThrow()
    expect(plan({ entry_type: 'FAILED_BREAKOUT' })).not.toThrow()
    expect(note({ entry_type: 'SP2L_E1' })).toThrow(refusedBy('entry_type_only_on_a_plan'))
    for (const value of ['SP2L', 'first_touch', '']) expect(plan({ entry_type: value })).toThrow(refusedBy('entry_type_is_known'))
  })

  it('takes his exit reason on a result only — with no ticket — and only the nine', () => {
    expect(result({ exit_why: 'FEAR' })).not.toThrow()
    expect(result({ exit_why: 'BE_STOP', mt5_ticket: 'DEAL:9', exit_reason: 'STOP' })).not.toThrow()
    expect(plan({ exit_why: 'FEAR' })).toThrow(refusedBy('exit_why_only_on_a_result'))
    for (const value of ['SL', 'fear', 'GREED']) expect(result({ exit_why: value })).toThrow(refusedBy('exit_why_is_known'))
  })

  it('still refuses a widened word in MetaTrader’s own exit_reason', () => {
    expect(result({ mt5_ticket: 'DEAL:9', exit_reason: 'FEAR' })).toThrow(refusedBy('exit_reason_is_known'))
  })

  it('takes a missed instant on a plan only, in UTC', () => {
    expect(plan({ missed_at: MISSED })).not.toThrow()
    expect(note({ missed_at: MISSED })).toThrow(refusedBy('missed_only_on_a_plan'))
    for (const value of ['2026-10-21T10:35:00+03:30', 'yesterday']) expect(plan({ missed_at: value })).toThrow(refusedBy('missed_at_is_utc'))
  })

  it('takes a verdict only on a missed plan, only the four, and always with its bar', () => {
    expect(plan({ missed_at: MISSED, hypo_outcome: 'AMBIGUOUS', hypo_at: MISSED })).not.toThrow()
    expect(plan({ hypo_outcome: 'TARGET', hypo_at: MISSED })).toThrow(refusedBy('hypo_only_on_a_missed_plan'))
    expect(plan({ missed_at: MISSED, hypo_outcome: 'WIN', hypo_at: MISSED })).toThrow(refusedBy('hypo_outcome_is_known'))
    expect(plan({ missed_at: MISSED, hypo_outcome: 'STOP' })).toThrow(refusedBy('hypo_at_goes_with_its_outcome'))
    expect(plan({ missed_at: MISSED, hypo_at: MISSED })).toThrow(refusedBy('hypo_at_goes_with_its_outcome'))
    expect(plan({ missed_at: MISSED, hypo_outcome: 'STOP', hypo_at: '2026-10-21 07:05' })).toThrow(refusedBy('hypo_at_is_utc'))
  })
})

describe('day_ends and the two settings, at the table', () => {
  let accountId: string
  beforeEach(() => {
    accountId = createAccount(temp.db, makeAccount()).id
  })
  const end = (more: Record<string, unknown> = {}) => () =>
    temp.db.prepare('INSERT INTO day_ends (id, account_id, broker_day, ended_at, ended_by, end_note) VALUES (@id, @account_id, @broker_day, @ended_at, @ended_by, @end_note)')
      .run({ id: testId('end'), account_id: accountId, broker_day: '2026-10-21', ended_at: '2026-10-21T08:00:00.000Z', ended_by: 'TWO_TRADES', end_note: null, ...more })
  const setting = (column: string, value: unknown) => () =>
    temp.db.prepare(`INSERT INTO account_guard_settings (account_id, ${column}, updated_at) VALUES (?, ?, ?)`).run(createAccount(temp.db, makeAccount()).id, value, INSTANT)

  it('takes one end per account and broker day, and refuses a second', () => {
    expect(end()).not.toThrow()
    expect(end({ ended_by: 'MANUAL' })).toThrow(/UNIQUE constraint failed: day_ends.account_id, day_ends.broker_day/)
    expect(end({ broker_day: '2026-10-22' })).not.toThrow()
  })

  it('refuses an unknown reason, a non-UTC instant, a bad day and a note that is not one short line', () => {
    expect(end({ ended_by: 'TIRED' })).toThrow(refusedBy('day_end_reason_is_known'))
    expect(end({ ended_at: '2026-10-21T11:30:00+03:30' })).toThrow(refusedBy('day_end_at_is_utc'))
    expect(end({ broker_day: '21-10-2026' })).toThrow(refusedBy('day_end_day_is_a_day'))
    for (const note of ['', ' padded', 'two\nlines', 'x'.repeat(121)]) expect(end({ end_note: note })).toThrow(refusedBy('day_end_note_is_one_short_line'))
    expect(end({ end_note: 'x'.repeat(120) })).not.toThrow()
  })

  it('goes with its account', () => {
    end()()
    temp.db.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM day_ends').get()).toEqual({ n: 0 })
  })

  it('refuses a FIRST_TOUCH warning that is not one line of 1…120, and an urge window outside 0…240', () => {
    for (const text of ['', ' x', 'a\tb', 'y'.repeat(121)]) expect(setting('first_touch_warning', text)).toThrow(refusedBy('first_touch_warning_is_one_line'))
    for (const minutes of [-1, 241, 1.5]) expect(setting('missed_urge_minutes', minutes)).toThrow(refusedBy('missed_urge_minutes_in_range'))
    expect(setting('missed_urge_minutes', 0)).not.toThrow()
    expect(setting('missed_urge_minutes', 240)).not.toThrow()
  })
})

/** A whole row, every column named — the shape a restore inserts. */
function insertRow(db: Db, row: Record<string, unknown>): void {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
