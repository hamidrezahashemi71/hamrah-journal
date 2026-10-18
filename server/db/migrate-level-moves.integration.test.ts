import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { RECORDER_96938_20261015 } from '../../shared/level-moves/fixtures-96938.ts'
import type { RecorderFileEntry } from '../../shared/stops/recorder-file.ts'
import { backfillLevelMoves } from '../dev/backfill-level-moves.ts'
import { recordRecorderMoves } from '../live/level-moves.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { listLevelMoves, recordLevelMoves } from '../repository/level-moves.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { insertCardBefore0036 } from '../test-support/cards-before-0026.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0034 against a journal that already exists, and `position_level_moves` held at the table** (STOP-HIST-1,
 * D-571): raw SQL for every CHECK, because a restore inserts rows directly; the dedupe; the cascade; and the backfill —
 * idempotent, and adding nothing after the live tick has kept the same lines.
 */
const MIGRATION = '0034_position_level_moves.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0034-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0033.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const moveRow = (accountId: string, over: Record<string, unknown> = {}) => ({
  id: testId('move'), account_id: accountId, position_ticket: 'POSITION:14178684', broker_time: '2026-10-15T12:10:01', level: 'SL',
  price_scale: 1000, to_scaled: 4_148_284, source: 'RECORDER', recorded_at: INSTANT, ...over,
})
const insert = (db: Db, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO position_level_moves (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const count = (db: Db): number => (db.prepare('SELECT COUNT(*) AS n FROM position_level_moves').get() as { n: number }).n

describe('0034 on a journal that already exists', () => {
  // "And the last" moved to 0035's own test when 0035 arrived (FIELD-1C).
  it('is the one after 0033', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0033_day_contexts.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0033_day_contexts.sql')
  })

  it('keeps every account and card, and starts the table empty', () => {
    const account = createAccount(journal, makeAccount({ mt5_account_number: 96_938 }))
    insertCardBefore0036(journal, makeCard(account.id))
    const everything = (): unknown[] => [listAccounts(journal), journal.prepare('SELECT * FROM cards ORDER BY id').all()]
    const before = everything()
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
    expect(everything()).toEqual(before)
    expect(count(journal)).toBe(0)
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('position_level_moves, at the table', () => {
  const raw = (over: Record<string, unknown>): void => {
    insert(temp.db, moveRow(createAccount(temp.db, makeAccount()).id, over))
  }

  it.each([
    ['an SL move', {}],
    ['a TP move at 2 digits', { level: 'TP', price_scale: 100, to_scaled: 416_015 }],
    ['a removal', { to_scaled: null }],
    ['a backfilled row stamped in UTC', { source: 'BACKFILL', recorded_at: '2026-10-15T09:00:00Z' }],
  ])('takes %s', (_label, values) => {
    expect(() => { raw(values) }).not.toThrow()
  })

  it.each([
    ['level_move_id_is_an_id', { id: 'short' }],
    ['level_move_ticket_is_a_position', { position_ticket: 'DEAL:1' }],
    ['level_move_ticket_is_a_position', { position_ticket: 'POSITION:0' }],
    ['level_move_time_has_no_offset', { broker_time: '2026-10-15T12:10:01+03:00' }],
    ['level_move_is_sl_or_tp', { level: 'sl' }],
    ['level_move_scale_is_a_power_of_ten', { price_scale: 250 }],
    ['level_move_to_is_a_price', { to_scaled: 0 }],
    ['level_move_to_is_a_price', { to_scaled: 41.5 }],
    ['level_move_source_is_known', { source: 'SYNC' }],
    ['level_move_recorded_at_is_an_instant', { recorded_at: '2026-10-15T12:10:01' }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { raw(values) }).toThrow(refusedBy(constraint))
  })

  it('stores a move once — the same position, stamp, level and level — a removal too; another level at that stamp is another row', () => {
    const account = createAccount(temp.db, makeAccount())
    const rows = [moveRow(account.id), moveRow(account.id, { to_scaled: null }), moveRow(account.id, { to_scaled: 4_150_000 })]
    expect(recordLevelMoves(temp.db, rows.map((row) => ({ ...row, level: 'SL' as const, source: 'RECORDER' as const })))).toBe(3)
    const again = rows.map((row) => ({ ...row, id: testId('move'), level: 'SL' as const, source: 'BACKFILL' as const }))
    expect(recordLevelMoves(temp.db, again)).toBe(0)
    expect(count(temp.db)).toBe(3)
  })

  it('goes with its account', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, moveRow(account.id))
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(count(temp.db)).toBe(0)
  })
})

describe('the backfill', () => {
  const LOGIN = 96_938
  const files: RecorderFileEntry[] = [{ name: 'events-96938-20261015.csv', text: RECORDER_96938_20261015 }]
  // Broker clock UTC+3, so 13:30 his time (UTC+3:30) on 2026-10-15 is 13:00 on the broker's clock — the same day.
  const now = new Date('2026-10-15T10:00:00Z')
  const bound = (): string => {
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
    expect(temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(account.id).changes).toBe(1)
    recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: '2026-10-15', offset_minutes: 180, measured_at: INSTANT })
    return account.id
  }
  const run = (write: boolean) => backfillLevelMoves(temp.db, { filesOf: () => files, now, newId: () => testId('move'), write })

  it('stores what his real file holds of today’s long — the SL first seen at 12:10:01, no row at 12:31 — and nothing twice', () => {
    const accountId = bound()
    const [report] = run(true)
    expect(report).toMatchObject({ login: LOGIN, brokerDay: '2026-10-15', added: 4, skipped: null })
    const stored = listLevelMoves(temp.db, accountId, ['POSITION:14178684'])
    expect(stored.map((move) => `${move.broker_time.slice(11)} ${move.level} ${String(move.to_scaled)} ${move.source}`)).toEqual([
      '12:10:01 SL 4148284 BACKFILL', '12:10:01 TP 4161703 BACKFILL', '12:38:40 TP 4159859 BACKFILL', '12:43:32 TP 4160158 BACKFILL',
    ])
    expect(run(true)[0]?.added).toBe(0)
    expect(count(temp.db)).toBe(4)
  })

  it('adds nothing after the live tick has kept the same lines', () => {
    const accountId = bound()
    const tick = recordRecorderMoves(temp.db, {
      accountId, login: LOGIN, entries: files, openTickets: new Set(), dayStartUnix: Date.parse('2026-10-15T00:00:00Z') / 1000,
      source: 'RECORDER', newId: () => testId('move'), at: INSTANT,
    })
    expect(tick.added).toBe(4)
    expect(run(true)[0]?.added).toBe(0)
    expect(new Set(listLevelMoves(temp.db, accountId, ['POSITION:14178684']).map((move) => move.source))).toEqual(new Set(['RECORDER']))
  })

  it('stores nothing on a dry run, and skips a login whose broker clock was never measured', () => {
    bound()
    expect(run(false)[0]).toMatchObject({ added: 0, skipped: null })
    expect(run(false)[0]?.readings).toHaveLength(4)
    expect(count(temp.db)).toBe(0)
    createAccount(temp.db, makeAccount({ mt5_account_number: 1 }))
    expect(run(false).find((report) => report.login === 1)?.skipped).toBe('no broker clock measured yet')
  })
})
