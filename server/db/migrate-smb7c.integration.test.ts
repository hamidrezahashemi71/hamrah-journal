import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DayRoutineRowSchema } from '../../shared/schemas/day-routine.ts'
import { installAnalyticsViews } from '../analytics/install.ts'
import { createAccount, deleteAccount } from '../repository/accounts.ts'
import { deleteCard, deleteCardPermanently, restoreCard } from '../repository/deleted-cards.ts'
import { insertCardBefore0065 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0062 on a journal that already exists** (SMB7-C, S2): PREP-1's «تأیید پرپ» moved off the prep runs into the
 * day's one routine row — the **earliest** press of the day by its instant, not by its text — and `confirmed_at` dropped
 * with the analytics' TEMP views installed on the same connection, every other column and row of `prep_runs` as it was;
 * `day_routines`' rules held by the table (raw SQL for every named CHECK, the schema refusing the same rows); what a row
 * goes with; and the account's two new columns, NULL on the rows that existed.
 *
 * Red-proof, against this file alone: the move's `ORDER BY unixepoch(…)` changed to `ORDER BY run.confirmed_at` — "moves
 * the earliest press of the day" failed (the text order picked 07:00Z over 10:01+03:30, which is 06:31Z).
 */
const MIGRATION = '0062_smb7c.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const DAY = '2026-11-09'

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let otherId: string
let cardId: string

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

const insertInto = (table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const count = (table: string): unknown => journal.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()
const columnsOf = (table: string): string[] => (journal.pragma(`table_info(${table})`) as { name: string }[]).map((column) => column.name)

let runs = 0
const run = (over: Record<string, unknown>): Record<string, unknown> => ({
  id: `11111111-1111-4111-8111-${String((runs += 1)).padStart(12, '0')}`, account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label: 'RANGE',
  ratio_bp: 4257, move_atr_hundredths: 801, atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: `${DAY}T09:30:00`,
  imported_at: INSTANT, source: 'indicator', card_id: null, confirmed_at: null, ...over,
})

const routine = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  account_id: accountId, broker_day: '2026-11-10', prep_confirmed_at: null, strength: null, no_trade_card_id: null, finished_at: null, skipped_steps: null, ...over,
})
/** The schema reads `skipped_steps` as the array the repository parses it into. */
const parsed = (row: Record<string, unknown>) => DayRoutineRowSchema.safeParse({ ...row, skipped_steps: typeof row.skipped_steps === 'string' ? JSON.parse(row.skipped_steps) as unknown : row.skipped_steps })

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0062-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0061.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  otherId = createAccount(journal, makeAccount({ name: 'Alpari', mt5_account_number: 53_238_766 })).id
  cardId = insertCardBefore0065(journal, makeCard(accountId, { body: 'No-Trade: وسط رنج / خلاف روز / بعد از E-Gap' })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

describe('0062 on a journal that already exists', () => {
  it('is the one after 0061', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0061_prep1.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0061_prep1.sql')
  })

  it('moves the earliest press of the day into one routine row, and drops the column — the analytics views installed', () => {
    // 10:01+03:30 is 06:31Z — earlier than 07:00Z, though its text sorts after it.
    insertInto('prep_runs', run({ symbol: 'XAUUSD', confirmed_at: '2026-11-09T07:00:00Z' }))
    insertInto('prep_runs', run({ symbol: 'US30', confirmed_at: '2026-11-09T10:01:00+03:30' }))
    insertInto('prep_runs', run({ symbol: 'EURUSD' }))
    insertInto('prep_runs', run({ broker_day: '2026-11-06' })) // a day he never pressed: no row
    insertInto('prep_runs', run({ account_id: otherId, confirmed_at: '2026-11-09T10:20:00+03:30' }))
    const kept = (): unknown => journal.prepare(`SELECT ${columnsOf('prep_runs').filter((column) => column !== 'confirmed_at').join(', ')} FROM prep_runs ORDER BY rowid`).all()
    const before = kept()
    // Today's views name 0068's two cards columns and 0069's one, 0076's table and 0096's three, which a journal at 0061 does not have: bare
    // stand-ins, so the views compile here and 0062's DROP COLUMN still meets them installed — what this case is about.
    journal.exec('ALTER TABLE cards ADD COLUMN triggered_at TEXT; ALTER TABLE cards ADD COLUMN target_rule TEXT; ALTER TABLE cards ADD COLUMN order_type TEXT;')
    journal.exec('ALTER TABLE cards ADD COLUMN target2_price_scaled INTEGER; ALTER TABLE cards ADD COLUMN part1_lots_hundredths INTEGER; ALTER TABLE executor_orders ADD COLUMN part INTEGER;')
    journal.exec('CREATE TABLE entry_triggers (card_id TEXT, entry_trigger TEXT)')
    installAnalyticsViews(journal)
    apply()
    expect(columnsOf('prep_runs')).not.toContain('confirmed_at')
    expect(kept()).toEqual(before)
    expect(journal.prepare('SELECT account_id, broker_day, prep_confirmed_at, strength, no_trade_card_id, finished_at, skipped_steps FROM day_routines ORDER BY prep_confirmed_at').all()).toEqual([
      { account_id: accountId, broker_day: DAY, prep_confirmed_at: '2026-11-09T10:01:00+03:30', strength: null, no_trade_card_id: null, finished_at: null, skipped_steps: null },
      { account_id: otherId, broker_day: DAY, prep_confirmed_at: '2026-11-09T10:20:00+03:30', strength: null, no_trade_card_id: null, finished_at: null, skipped_steps: null },
    ])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('adds the identity and the challenge to the account’s settings, NULL on the rows that were there', () => {
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(accountId, INSTANT)
    apply()
    expect(journal.prepare('SELECT identity_text, setup_challenge_from FROM account_guard_settings').get()).toEqual({ identity_text: null, setup_challenge_from: null })
  })

  it('creates nothing else: no trigger, no index of its own', () => {
    apply()
    expect(journal.prepare("SELECT type, name FROM sqlite_master WHERE tbl_name = 'day_routines' ORDER BY name").all()).toEqual([
      { type: 'table', name: 'day_routines' }, { type: 'index', name: 'sqlite_autoindex_day_routines_1' },
    ])
  })
})

describe('day_routines — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a row at each stage: the press alone, the note alone, finished with or without skips and strength', () => {
    const rows = [
      routine({ broker_day: '2026-11-10', prep_confirmed_at: INSTANT }),
      routine({ broker_day: '2026-11-11', no_trade_card_id: cardId }),
      routine({ broker_day: '2026-11-12', no_trade_card_id: cardId, finished_at: INSTANT, skipped_steps: '[]' }),
      routine({ broker_day: '2026-11-13', no_trade_card_id: cardId, finished_at: INSTANT, skipped_steps: '["MORNING","SILENCE"]', strength: 'WEAK' }),
    ]
    for (const row of rows) {
      insertInto('day_routines', row)
      expect(parsed(row).success).toBe(true)
    }
    expect(count('day_routines')).toEqual({ n: 4 })
  })

  it.each([
    ['day_routine_account_is_an_id', { account_id: 'short' }],
    ['day_routine_day_is_a_day', { broker_day: '2026-11-1' }],
    ['day_routine_prep_confirmed_at_is_an_instant', { prep_confirmed_at: '2026-11-10 10:02' }],
    ['day_routine_strength_is_known', { strength: 'MEDIUM', finished_at: INSTANT, skipped_steps: '[]' }],
    ['day_routine_note_is_an_id', { no_trade_card_id: 'short' }],
    ['day_routine_finished_at_is_an_instant', { finished_at: '2026-11-10T10:14:00', skipped_steps: '[]' }],
    ['day_routine_skipped_steps_is_an_array', { finished_at: INSTANT, skipped_steps: '"SILENCE"' }],
    ['day_routine_skips_with_the_finish', { finished_at: INSTANT }],
    ['day_routine_skips_with_the_finish', { skipped_steps: '[]' }],
    ['day_routine_strength_with_the_finish', { strength: 'STRONG' }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insertInto('day_routines', routine(over)) }).toThrow(new RegExp(`CHECK constraint failed: ${constraint}`))
    expect(parsed(routine(over)).success).toBe(false)
  })

  it('holds one row per account and broker day, and none for an account or a note the journal does not hold', () => {
    insertInto('day_routines', routine())
    expect(() => { insertInto('day_routines', routine({ prep_confirmed_at: INSTANT })) }).toThrow(/UNIQUE constraint failed: day_routines.account_id, day_routines.broker_day/)
    insertInto('day_routines', routine({ account_id: otherId }))
    expect(() => { insertInto('day_routines', routine({ account_id: '00000000-0000-4000-8000-000000000000', broker_day: '2026-11-11' })) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { insertInto('day_routines', routine({ broker_day: '2026-11-12', no_trade_card_id: '00000000-0000-4000-8000-000000000000' })) }).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('refuses a skipped step the flow does not have, or one twice, in the schema', () => {
    expect(parsed(routine({ finished_at: INSTANT, skipped_steps: ['NEWS'] })).success).toBe(false)
    expect(parsed(routine({ finished_at: INSTANT, skipped_steps: ['SILENCE', 'MORNING'] })).success).toBe(false)
    expect(parsed(routine({ finished_at: INSTANT, skipped_steps: ['SILENCE', 'SILENCE'] })).success).toBe(false)
  })

  it.each([
    ['identity_text_is_one_line', { identity_text: '' }],
    ['identity_text_is_one_line', { identity_text: ' من معامله‌گر PLAY-1 هستم' }],
    ['identity_text_is_one_line', { identity_text: 'خط اول\nخط دوم' }],
    ['identity_text_is_one_line', { identity_text: 'x'.repeat(201) }],
    ['setup_challenge_from_is_a_day', { setup_challenge_from: '2026-11-10T00:00' }],
  ])('the account’s settings refuse a row breaking %s', (constraint, over) => {
    expect(() => { insertInto('account_guard_settings', { account_id: accountId, updated_at: INSTANT, ...over }) }).toThrow(new RegExp(`CHECK constraint failed: ${constraint}`))
  })
})

describe('what a row goes with', () => {
  beforeEach(() => {
    apply()
    insertInto('day_routines', routine({ no_trade_card_id: cardId, finished_at: INSTANT, skipped_steps: '[]' }))
  })

  it('the note’s bin keeps the link; its permanent delete lets go of it and the finished routine stands', () => {
    migrateDeliberately(journal) // the bin is the latest journal's: it reads every cards column since (0065's show_on_chart)
    expect(deleteCard(journal, cardId, INSTANT)).not.toBeNull()
    expect(journal.prepare('SELECT no_trade_card_id FROM day_routines').get()).toEqual({ no_trade_card_id: cardId })
    expect(restoreCard(journal, cardId)).not.toBeNull()
    expect(deleteCard(journal, cardId, INSTANT)).not.toBeNull()
    expect(deleteCardPermanently(journal, temp.mediaRoot, cardId)).not.toBeNull()
    expect(journal.prepare('SELECT no_trade_card_id, finished_at FROM day_routines').get()).toEqual({ no_trade_card_id: null, finished_at: INSTANT })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('the account’s delete takes it, and counts it (rule 6)', () => {
    migrateDeliberately(journal) // the delete counts what every later migration holds (0082's lesson_tags, D-1084)
    const counts = deleteAccount(journal, temp.mediaRoot, accountId)
    expect(counts).toMatchObject({ routines: 1 })
    expect(count('day_routines')).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
