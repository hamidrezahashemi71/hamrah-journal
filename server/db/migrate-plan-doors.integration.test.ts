import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { OutsideCardSchema } from '../../shared/schemas/outside-card.ts'
import { PlanDoorAccountSchema } from '../../shared/schemas/plan-doors.ts'
import { PlanInboxRowSchema } from '../../shared/schemas/plan-inbox.ts'
import { createAccount, deleteAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { getPlanDoors, listAllPlanDoors, setDoorSwitch } from '../repository/plan-door-accounts.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0098 on a journal that already exists, and what its three tables hold** (SCAN-2, D-1261): three tables and one
 * partial index, no other object touched and no row moved; each CHECK asked by raw SQL on the LATEST schema, and the row's
 * schema asked the same values — one shape held twice, for a restore inserts rows directly and a backup parses every row.
 *
 * Red-proofs, each against this file alone: a CHECK taken out of the DDL; an ON press of one door that writes the other's
 * columns; an OFF press that drops the consent.
 */
const MIGRATION = '0098_plan_doors.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const AT = '2026-12-27T08:30:00.000Z'
const FOLDER = 'C:\\Forex Trading\\journal-exports\\plan-inbox'
const SHA = 'a1'.repeat(32)
const FILE = 'plan-20261227-103000-XAUUSD.txt'
const NOBODY = '3f2504e0-4f89-41d3-9a0c-0305e82c3399'

let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

describe('0098 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0098-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0097.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
    createAccount(journal, makeAccount({ name: 'Alpari-25K' }))
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })
  const schema = (): { name: string; sql: string | null }[] => journal.prepare('SELECT name, sql FROM sqlite_master ORDER BY type, name').all() as { name: string; sql: string | null }[]
  const everything = (): Record<string, unknown[]> => {
    const tables = (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations' ORDER BY name").all() as { name: string }[]).map((row) => row.name)
    return Object.fromEntries(tables.map((table) => [table, journal.prepare(`SELECT * FROM ${table}`).all()]))
  }

  it('is the one after 0097', () => {
    expect(BEFORE.at(-1)).toBe('0097_size_ceiling.sql')
  })

  it('adds three empty tables and one index of its own — and changes no other object and no row', () => {
    const [objects, before] = [schema(), everything()]
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    const added = schema().filter((object) => !objects.some((one) => one.name === object.name)).map((object) => object.name).sort()
    expect(added).toEqual(['outside_cards', 'plan_door_accounts', 'plan_inbox', 'sqlite_autoindex_outside_cards_1', 'sqlite_autoindex_plan_door_accounts_1', 'sqlite_autoindex_plan_inbox_1', 'uq_plan_inbox_block'])
    expect(schema().filter((object) => !added.includes(object.name))).toEqual(objects)
    expect(everything()).toEqual({ ...before, outside_cards: [], plan_door_accounts: [], plan_inbox: [] })
    expect(journal.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND (sql LIKE '%outside_cards%' OR sql LIKE '%plan_door%' OR sql LIKE '%plan_inbox%')").all()).toEqual([])
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })
})

/** Whether the table takes the row — and, when it does not, what it names. A row taken is rolled back. */
function askedOf(db: Db, table: string, row: Record<string, unknown>): string {
  const columns = Object.keys(row)
  let answer = 'taken'
  const undo = new Error('undo')
  try {
    db.transaction(() => {
      db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((name) => `@${name}`).join(', ')})`).run(row)
      throw undo
    })()
  } catch (error) {
    if (error !== undo) answer = (error as Error).message.replace('CHECK constraint failed: ', '')
  }
  return answer
}

describe('what the tables hold, on the latest schema', () => {
  let accountId: string
  let planId: string
  beforeEach(() => {
    accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-25K' })).id
    planId = createCard(temp.db, makeCard(accountId, { kind: 'PLAN' }), BY_OWNER).id
  })

  const door = (change: Record<string, unknown> = {}): Record<string, unknown> => ({
    account_id: accountId, pastes: 1, files: 1, paste_consent_version: 1, paste_consented_at: AT, file_consent_version: 1, file_consented_at: AT, file_consented_folder: FOLDER, ...change,
  })
  const outside = (change: Record<string, unknown> = {}): Record<string, unknown> => ({
    card_id: planId, source: 'PLAN_BLOCK', format_version: 2, scan_id: '20261227-095845-XAUUSD', block_sha256: SHA, read_written_broker: '2026-12-27 09:58:45', read_tick_broker: '2026-12-27 09:58:44',
    m1_closed_broker: '2026-12-27 09:57:00', m5_closed_broker: '2026-12-27 09:50:00', chat_clock: '2026-12-27T11:29:10+03:30', age_seconds: 42, seen_at: AT, ...change,
  })
  const file = (change: Record<string, unknown> = {}): Record<string, unknown> => ({
    file_name: FILE, size_bytes: 512, mtime_ms: 1_798_000_000_000, block_sha256: SHA, state: 'READY', refusal: null, age_seconds: 42, seen_at: AT, card_id: null, account_id: accountId, ...change,
  })
  const NO_FILE_CONSENT = { files: 0, file_consent_version: null, file_consented_at: null, file_consented_folder: null }
  const NO_PASTE_CONSENT = { pastes: 0, paste_consent_version: null, paste_consented_at: null }

  it('are empty in a raw journal: no door is on until he opens one (C17)', () => {
    for (const table of ['plan_door_accounts', 'outside_cards', 'plan_inbox']) expect(temp.db.prepare(`SELECT * FROM ${table}`).all()).toEqual([])
    expect(getPlanDoors(temp.db, accountId)).toBeNull()
  })

  it.each([
    ['both doors on', {}], ['both off, the consents kept', { pastes: 0, files: 0 }], ['the paste alone', NO_FILE_CONSENT], ['the folder alone', NO_PASTE_CONSENT],
    ['a stamp with no fraction', { paste_consented_at: '2026-12-27T08:30:00Z' }], ['a Farsi folder', { file_consented_folder: 'D:\\ژورنال\\پلن' }],
  ])('a doors row: %s — and the row’s schema takes it too', (_name, change) => {
    expect([askedOf(temp.db, 'plan_door_accounts', door(change)), PlanDoorAccountSchema.safeParse(door(change)).success]).toEqual(['taken', true])
  })

  it.each([
    ['a short account id', { account_id: 'abc' }, 'plan_door_account_is_an_id'],
    ['pastes 2', { pastes: 2 }, 'plan_door_pastes_is_a_switch'], ['files 0.5', { files: 0.5 }, 'plan_door_files_is_a_switch'],
    ['paste version 0', { paste_consent_version: 0 }, 'plan_door_paste_version_is_a_version'], ['file version past the most', { file_consent_version: 1_000_001 }, 'plan_door_file_version_is_a_version'],
    ['a paste stamp with an offset', { paste_consented_at: '2026-12-27T12:00:00+03:30' }, 'plan_door_paste_consented_at_is_utc'],
    ['a NUL after a paste stamp', { paste_consented_at: `${AT}\u0000junk` }, 'plan_door_paste_consented_at_is_utc'],
    ['a file stamp of month 13', { file_consented_at: '2026-13-27T08:30:00Z' }, 'plan_door_file_consented_at_is_utc'],
    ['a folder of 2', { file_consented_folder: 'C:' }, 'plan_door_file_consented_folder_is_a_path'], ['a folder with a TAB', { file_consented_folder: `${FOLDER}\t` }, 'plan_door_file_consented_folder_is_a_path'],
    ['half a paste consent', { ...NO_PASTE_CONSENT, paste_consent_version: 1 }, 'plan_door_paste_consent_is_whole'],
    ['a file consent with no folder', { file_consented_folder: null }, 'plan_door_file_consent_is_whole'], ['a folder with no consent', { ...NO_FILE_CONSENT, file_consented_folder: FOLDER }, 'plan_door_file_consent_is_whole'],
    ['the paste on with no consent', { ...NO_PASTE_CONSENT, pastes: 1 }, 'plan_door_paste_on_has_consent'], ['the folder on with no consent', { ...NO_FILE_CONSENT, files: 1 }, 'plan_door_file_on_has_consent'],
  ])('a doors row refuses %s — and so does its schema', (_name, change, constraint) => {
    expect([askedOf(temp.db, 'plan_door_accounts', door(change)), PlanDoorAccountSchema.safeParse(door(change)).success]).toEqual([constraint, false])
  })

  it.each([
    ['whole', {}], ['with none of its clocks', { scan_id: null, read_written_broker: null, read_tick_broker: null, m1_closed_broker: null, m5_closed_broker: null, chat_clock: null, age_seconds: null }],
    ['a read of years ago, never refused for age', { read_written_broker: '2019-01-01 00:00:00', age_seconds: 252_000_000 }], ['a read ahead of now', { age_seconds: -400_000_000_000 }],
    ['the scan log’s, with no block', { source: 'SCAN_LOG', block_sha256: null }], ['an offset of 14:59', { chat_clock: '2026-12-27T11:29:10-14:59' }], ['a leap day', { m1_closed_broker: '2028-02-29 23:59:59' }],
  ])('an outside row: %s — and the row’s schema takes it too', (_name, change) => {
    expect([askedOf(temp.db, 'outside_cards', outside(change)), OutsideCardSchema.safeParse(outside(change)).success]).toEqual(['taken', true])
  })

  it.each([
    ['a short card id', { card_id: 'abc' }, 'outside_card_is_an_id'], ['another source', { source: 'PLAN' }, 'outside_card_source_is_known'],
    ['version 0', { format_version: 0 }, 'outside_card_format_version_is_a_version'], ['a scan id with a space', { scan_id: 'a b' }, 'outside_card_scan_id_is_plain'],
    ['a scan id of 81', { scan_id: 'a'.repeat(81) }, 'outside_card_scan_id_is_plain'], ['a hash in capitals', { block_sha256: SHA.toUpperCase() }, 'outside_card_block_is_a_sha256'],
    ['a NUL after a hash', { block_sha256: `${SHA}\u0000x` }, 'outside_card_block_is_a_sha256'], ['a T in a broker stamp', { read_written_broker: '2026-12-27T09:58:45' }, 'outside_card_read_written_broker_is_broker_time'],
    ['30 February', { read_tick_broker: '2026-02-30 09:58:44' }, 'outside_card_read_tick_broker_is_broker_time'], ['hour 24', { m1_closed_broker: '2026-12-27 24:00:00' }, 'outside_card_m1_closed_broker_is_broker_time'],
    ['a NUL after a broker stamp', { m5_closed_broker: '2026-12-27 09:50:00\u0000x' }, 'outside_card_m5_closed_broker_is_broker_time'],
    ['a chat clock with no offset', { chat_clock: '2026-12-27T11:29:10Z' }, 'outside_card_chat_clock_is_an_instant'], ['a chat clock at +15:00', { chat_clock: '2026-12-27T11:29:10+15:00' }, 'outside_card_chat_clock_is_an_instant'],
    ['a chat clock past year 9999 in UTC', { chat_clock: '9999-12-31T23:59:59-14:59' }, 'outside_card_chat_clock_is_an_instant'], ['a chat clock of 31 April', { chat_clock: '2026-04-31T11:29:10+03:30' }, 'outside_card_chat_clock_is_an_instant'], ['a chat clock at hour 24', { chat_clock: '2026-12-27T24:00:00+03:30' }, 'outside_card_chat_clock_is_an_instant'],
    ['an age of half a second', { age_seconds: 0.5 }, 'outside_card_age_is_seconds'], ['an age past two years’ reach', { age_seconds: 400_000_000_001 }, 'outside_card_age_is_seconds'],
    ['a seen stamp of six digits', { seen_at: '2026-12-27T08:30:00.123456Z' }, 'outside_card_seen_at_is_utc'], ['a block with no hash', { block_sha256: null }, 'outside_card_block_has_identity'],
    ['the scan log with no scan', { source: 'SCAN_LOG', scan_id: null }, 'outside_scan_card_names_its_scan'], ['an age with no read', { read_written_broker: null }, 'outside_card_age_has_its_read'],
  ])('an outside row refuses %s — and so does its schema', (_name, change, constraint) => {
    expect([askedOf(temp.db, 'outside_cards', outside(change)), OutsideCardSchema.safeParse(outside(change)).success]).toEqual([constraint, false])
  })

  it.each([
    ['ready', () => ({})], ['taken, with its card', () => ({ state: 'TAKEN', card_id: planId })], ['taken, its card removed since', () => ({ state: 'TAKEN' })],
    ['refused, with no account and no hash', () => ({ state: 'REFUSED', refusal: 'خط ۳: قیمت خوانا نیست', account_id: null, block_sha256: null, age_seconds: null })],
    ['another login’s, with no account', () => ({ state: 'OTHER_LOGIN', account_id: null })], ['a file from before 1970', () => ({ mtime_ms: -1 })],
    ['a numbered name', () => ({ file_name: 'plan-20261227-103000-US500.CASH-12.txt' })],
  ])('an inbox row: %s — and the row’s schema takes it too', (_name, change) => {
    expect([askedOf(temp.db, 'plan_inbox', file(change())), PlanInboxRowSchema.safeParse(file(change())).success]).toEqual(['taken', true])
  })

  it.each([
    ['a path', { file_name: 'plan-20261227-103000-..\\XAUUSD.txt' }, 'plan_inbox_file_name_is_a_plan_file'], ['a lower-case symbol', { file_name: 'plan-20261227-103000-xauusd.txt' }, 'plan_inbox_file_name_is_a_plan_file'],
    ['a .tmp', { file_name: 'plan-20261227-103000-XAUUSD.tmp' }, 'plan_inbox_file_name_is_a_plan_file'], ['no symbol', { file_name: 'plan-20261227-103000-.txt' }, 'plan_inbox_file_name_is_a_plan_file'],
    ['a size below zero', { size_bytes: -1 }, 'plan_inbox_size_is_bytes'], ['a time with a fraction', { mtime_ms: 1.5 }, 'plan_inbox_mtime_is_ms'], ['a short hash', { block_sha256: 'a1' }, 'plan_inbox_block_is_a_sha256'],
    ['another state', { state: 'SENT' }, 'plan_inbox_state_is_known'], ['a refusal of 301', { state: 'REFUSED', refusal: 'x'.repeat(301) }, 'plan_inbox_refusal_is_a_line'],
    ['a refusal of two lines', { state: 'REFUSED', refusal: 'a\nb' }, 'plan_inbox_refusal_is_a_line'], ['an age past its reach', { age_seconds: -400_000_000_001 }, 'plan_inbox_age_is_seconds'],
    ['a seen stamp with an offset', { seen_at: '2026-12-27T08:30:00+03:30' }, 'plan_inbox_seen_at_is_utc'], ['a short card id', { state: 'TAKEN', card_id: 'abc' }, 'plan_inbox_card_is_an_id'],
    ['a short account id', { account_id: 'abc' }, 'plan_inbox_account_is_an_id'], ['ready with no account', { account_id: null }, 'plan_inbox_resolved_has_account'],
    ['refused with no reason', { state: 'REFUSED' }, 'plan_inbox_refused_says_why'], ['ready with a reason', { refusal: 'x' }, 'plan_inbox_refused_says_why'],
    ['another login’s with no hash', { state: 'OTHER_LOGIN', block_sha256: null, age_seconds: null }, 'plan_inbox_read_whole_has_identity'],
    ['an age with no hash', { state: 'REFUSED', refusal: 'x', block_sha256: null }, 'plan_inbox_age_only_when_read'],
  ])('an inbox row refuses %s — and so does its schema', (_name, change, constraint) => {
    expect([askedOf(temp.db, 'plan_inbox', file(change)), PlanInboxRowSchema.safeParse(file(change)).success]).toEqual([constraint, false])
  })

  it('an inbox row names a card only once it is taken', () => {
    for (const state of ['READY', 'DISMISSED', 'LAPSED', 'SEEN_BEFORE', 'OTHER_LOGIN']) {
      expect([askedOf(temp.db, 'plan_inbox', file({ state, card_id: planId })), PlanInboxRowSchema.safeParse(file({ state, card_id: planId })).success], state).toEqual(['plan_inbox_card_only_when_taken', false])
    }
  })

  const insert = (table: string, row: Record<string, unknown>): void => {
    temp.db.prepare(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map((name) => `@${name}`).join(', ')})`).run(row)
  }

  it('offers a block once an account: a second file of it is SEEN_BEFORE, whatever became of the first', () => {
    for (const state of ['READY', 'TAKEN', 'DISMISSED', 'LAPSED']) {
      insert('plan_inbox', file({ state }))
      const again = { file_name: 'plan-20261227-103500-XAUUSD.txt' }
      expect(askedOf(temp.db, 'plan_inbox', file(again)), state).toContain('UNIQUE constraint failed')
      expect(askedOf(temp.db, 'plan_inbox', file({ ...again, state: 'SEEN_BEFORE' })), state).toBe('taken')
      temp.db.prepare('DELETE FROM plan_inbox').run()
    }
  })

  it('refuses a card or an account the journal does not hold', () => {
    expect(askedOf(temp.db, 'plan_door_accounts', door({ account_id: NOBODY }))).toBe('FOREIGN KEY constraint failed')
    expect(askedOf(temp.db, 'outside_cards', outside({ card_id: NOBODY }))).toBe('FOREIGN KEY constraint failed')
    expect(askedOf(temp.db, 'plan_inbox', file({ state: 'TAKEN', card_id: NOBODY }))).toBe('FOREIGN KEY constraint failed')
  })

  it('a card removed for good takes its outside row, and leaves its file TAKEN — so the block is never offered again', () => {
    insert('outside_cards', outside({ source: 'PLAN_FILE' }))
    insert('plan_inbox', file({ state: 'TAKEN', card_id: planId }))
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(planId)
    expect(temp.db.prepare('SELECT * FROM outside_cards').all()).toEqual([])
    expect(temp.db.prepare('SELECT state, card_id FROM plan_inbox').all()).toEqual([{ state: 'TAKEN', card_id: null }])
    expect(askedOf(temp.db, 'plan_inbox', file({ file_name: 'plan-20261227-104000-XAUUSD.txt' }))).toContain('UNIQUE constraint failed')
  })

  it('an account’s delete takes its doors, its outside cards and its files — a taken one with them', () => {
    insert('plan_door_accounts', door())
    insert('outside_cards', outside())
    insert('plan_inbox', file({ state: 'TAKEN', card_id: planId }))
    expect(deleteAccount(temp.db, temp.mediaRoot, accountId)).not.toBeNull()
    for (const table of ['plan_door_accounts', 'outside_cards', 'plan_inbox']) expect(temp.db.prepare(`SELECT * FROM ${table}`).all(), table).toEqual([])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })
})

describe('the doors’ one writer', () => {
  let accountId: string
  beforeEach(() => { accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-25K' })).id })
  const OFF = { account_id: '', pastes: 0, files: 0, paste_consent_version: null, paste_consented_at: null, file_consent_version: null, file_consented_at: null, file_consented_folder: null }

  it('an ON press writes its own door and leaves the other as it stood, either order', () => {
    const paste = { door: 'pastes', on: true, consent: { version: 1, at: AT } } as const
    const folder = { door: 'files', on: true, consent: { version: 3, at: '2026-12-27T09:00:00Z', folder: FOLDER } } as const
    const PASTED = { pastes: 1, paste_consent_version: 1, paste_consented_at: AT }
    const FILED = { files: 1, file_consent_version: 3, file_consented_at: '2026-12-27T09:00:00Z', file_consented_folder: FOLDER }
    expect(setDoorSwitch(temp.db, accountId, paste)).toEqual({ ...OFF, account_id: accountId, ...PASTED })
    expect(setDoorSwitch(temp.db, accountId, folder)).toEqual({ account_id: accountId, ...PASTED, ...FILED })
    const other = createAccount(temp.db, makeAccount({ name: 'FeneFX' })).id
    expect(setDoorSwitch(temp.db, other, folder)).toEqual({ ...OFF, account_id: other, ...FILED })
    expect(setDoorSwitch(temp.db, other, paste)).toEqual({ account_id: other, ...PASTED, ...FILED })
    expect(listAllPlanDoors(temp.db)).toHaveLength(2)
  })

  it('an OFF press writes its switch alone and keeps the consent; with no row it writes nothing', () => {
    expect(setDoorSwitch(temp.db, accountId, { door: 'files', on: false })).toBeNull()
    setDoorSwitch(temp.db, accountId, { door: 'pastes', on: true, consent: { version: 1, at: AT } })
    setDoorSwitch(temp.db, accountId, { door: 'files', on: true, consent: { version: 1, at: AT, folder: FOLDER } })
    const on = getPlanDoors(temp.db, accountId)
    expect(setDoorSwitch(temp.db, accountId, { door: 'pastes', on: false })).toEqual({ ...on, pastes: 0 })
    expect(setDoorSwitch(temp.db, accountId, { door: 'files', on: false })).toEqual({ ...on, pastes: 0, files: 0 })
  })

  it('a second ON press at an earlier clock is taken; a consent the row refuses writes nothing', () => {
    setDoorSwitch(temp.db, accountId, { door: 'pastes', on: true, consent: { version: 1, at: AT } })
    expect(setDoorSwitch(temp.db, accountId, { door: 'pastes', on: true, consent: { version: 2, at: '2026-12-27T08:00:00Z' } })).toMatchObject({ paste_consent_version: 2, paste_consented_at: '2026-12-27T08:00:00Z' })
    const before = listAllPlanDoors(temp.db)
    expect(() => setDoorSwitch(temp.db, accountId, { door: 'files', on: true, consent: { version: 1, at: AT, folder: 'C:' } })).toThrow()
    expect(listAllPlanDoors(temp.db)).toEqual(before)
  })
})
