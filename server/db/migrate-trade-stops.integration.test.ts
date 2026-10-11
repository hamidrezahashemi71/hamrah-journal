import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { CARD_COLUMNS_SINCE_0017, makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

const MIGRATION = '0017_trade_stops.sql'
const SIX = ['stop_source', 'stop_set_broker_time', 'startup_stop_scaled', 'startup_target_scaled', 'close_stop_scaled', 'close_target_scaled']

/**
 * **Migration 0017's guarantees, held at the table** (day 23C-2, D-375): a `#trade`'s stop source, its time, and the
 * two stops shown and never used for risk. Raw SQL throughout, because the CHECK is the guarantee and `CardSchema` only
 * the first message (D-087): restore inserts rows directly. Every constraint is named, so `refusedBy` says which fired.
 */

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)

function insertRow(row: Record<string, unknown>): void {
  const columns = Object.keys(row)
  temp.db.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run(row)
}
const trade = (values: Record<string, unknown>): void => {
  insertRow({ ...makeTradeCard(createAccount(temp.db, makeAccount()).id), ...values })
}
const ofKind = (kind: 'PLAN' | 'NOTE', values: Record<string, unknown>): void => {
  insertRow({ ...makeCard(createAccount(temp.db, makeAccount()).id, { kind }), ...values })
}

/** 385779063 on 10-06: his stop from the log, the time it was set, and the pair at its close. */
const HIS = {
  stop_price_scaled: 415_294, target_price_scaled: 415_820, entry_price_scaled: 415_557,
  stop_source: 'TERMINAL_LOG', stop_set_broker_time: '2026-10-06T13:32:59', close_stop_scaled: 415_294, close_target_scaled: 415_820,
}

describe('"stop when set" and who saw it', () => {
  it('takes his 10-06 trade as the sync would write it, and each of the three sources', () => {
    for (const source of ['ORDER', 'RECORDER', 'TERMINAL_LOG']) {
      expect(() => { trade({ ...HIS, stop_source: source }) }).not.toThrow()
    }
  })

  it('refuses a source it does not know', () => {
    expect(() => { trade({ ...HIS, stop_source: 'PHONE' }) }).toThrow(refusedBy('stop_source_is_known'))
  })

  it('refuses a source with no stop: the source describes the stop', () => {
    expect(() => { trade({ ...HIS, stop_price_scaled: null }) }).toThrow(refusedBy('stop_source_has_its_stop'))
  })

  it('refuses a source without its time, and a time without its source', () => {
    expect(() => { trade({ ...HIS, stop_set_broker_time: null }) }).toThrow(refusedBy('stop_time_has_its_source'))
    expect(() => { trade({ ...HIS, stop_source: null }) }).toThrow(refusedBy('stop_time_has_its_source'))
  })

  it.each(['2026-10-06T13:32:59+03:00', '2026-10-06T13:32:59Z', '2026-10-06 13:32:59', '2026-10-06T13:32', ''])(
    'refuses %o, which is not a bare broker clock',
    (stamp) => {
      expect(() => { trade({ ...HIS, stop_set_broker_time: stamp }) }).toThrow(refusedBy('stop_time_has_no_offset'))
    },
  )

  it('keeps a stop he typed, with no source and no time', () => {
    expect(() => { trade({ stop_price_scaled: 438_941, stop_source: null, stop_set_broker_time: null }) }).not.toThrow()
  })

  it('refuses a source on a kind that holds no trade', () => {
    expect(() => { ofKind('PLAN', { symbol: 'XAUUSD', stop_price_scaled: 400_000, stop_source: 'ORDER', stop_set_broker_time: '2026-10-06T13:32:59' }) })
      .toThrow(refusedBy('stop_source_only_on_a_trade'))
  })
})

describe('"seen at startup" and "stop at close"', () => {
  const PRICES = [
    ['startup_stop_scaled', 'startup_stop_is_a_trade_price'],
    ['startup_target_scaled', 'startup_target_is_a_trade_price'],
    ['close_stop_scaled', 'close_stop_is_a_trade_price'],
    ['close_target_scaled', 'close_target_is_a_trade_price'],
  ] as const

  /** A stop moved to break-even, or trailed past the entry, is a real value at close: no losing-side rule here. */
  it.each(PRICES)('%s takes a value on the winning side of the entry', (column) => {
    expect(() => { trade({ [column]: 440_000 }) }).not.toThrow()
  })

  it.each(PRICES)('%s refuses zero, a negative, a kind that holds no trade, and a price with no symbol', (column, constraint) => {
    expect(() => { trade({ [column]: 0 }) }).toThrow(refusedBy(constraint))
    expect(() => { trade({ [column]: -1 }) }).toThrow(refusedBy(constraint))
    expect(() => { ofKind('NOTE', { [column]: 400_000 }) }).toThrow(refusedBy(constraint))
    expect(() => {
      trade({ symbol: null, entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, volume_lots_hundredths: null, [column]: 400_000 })
    }).toThrow(refusedBy(constraint))
  })
})

describe('0017 on a journal that already exists', () => {
  const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
  let journal: Db
  let scratch: string

  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(temp.dataRoot, 'before-0017-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0016.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })

  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('keeps every card as it was, with six nulls, and rebuilds nothing', () => {
    const account = makeAccount()
    const card = makeTradeCard(account.id)
    for (const [table, row] of [['accounts', account], ['cards', card]] as [string, Record<string, unknown>][]) {
      const values = Object.fromEntries(Object.entries(row).filter(([column]) => !CARD_COLUMNS_SINCE_0017.includes(column)))
      const columns = Object.keys(values)
      journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run(values)
    }
    const rootPage = (): unknown => journal.prepare("SELECT rootpage FROM sqlite_master WHERE type = 'table' AND name = 'cards'").get()
    const before = rootPage()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(rootPage()).toEqual(before)
    expect(journal.prepare(`SELECT ${SIX.join(', ')} FROM cards WHERE id = ?`).get(card.id)).toEqual(Object.fromEntries(SIX.map((column) => [column, null])))
    expect(journal.prepare('SELECT stop_price_scaled FROM cards WHERE id = ?').get(card.id)).toEqual({ stop_price_scaled: card.stop_price_scaled })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

// It was the last until 0018 (5L-A); `migrate-live-guard` now holds which is last.
it('is the one before 0018', () => {
  const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
  expect(all[all.indexOf(MIGRATION) + 1]).toBe('0018_live_guard.sql')
})
