import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { countAccountChildren } from '../repository/account-child-counts.ts'
import { createAccount, deleteAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { insertCardBefore0091 } from '../test-support/cards-before-0091.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0089 on a journal that already exists** (CHART-1, D-1127): two columns on `plan_chart_lines` — every row it
 * holds reads 0 in both — and one new table, `chart_levels`, with two indexes; every other object of the schema as it
 * was, no row moved. Every CHECK is tried with a row it refuses and the boundary row it admits (the plan's §6, the
 * reviewer's §11.4); the cascade from the account, the card's SET NULL and the instrument it may not lose.
 */
const MIGRATION = '0089_chart1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let otherId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0089-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0088.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal) // XAUUSD at 100 and US30 at 10 for every new account
  accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 })).id
  otherId = createAccount(journal, makeAccount({ name: 'FeneFx-Old', mt5_account_number: 53_196_379 })).id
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

interface Row {
  id: string; account_id: string; symbol: string; day: string; price_scaled: number; upper_scaled: number | null; price_scale: number
  label: string; kind: string | null; kept: number; source_card_id: string | null; position: number; created_at: string; updated_at: string
  removed_at: string | null
}
const AT = '2026-12-03T06:30:00.000Z'
/** 3640.50 on XAUUSD at its scale of 100 — his example's first line. */
const row = (extra: Partial<Row> = {}): Row => ({
  id: randomUUID(), account_id: accountId, symbol: 'XAUUSD', day: '2026-12-03', price_scaled: 364_050, upper_scaled: null, price_scale: 100,
  label: 'سقف پایین\u200cتر صبح؛ مرز کانال', kind: null, kept: 0, source_card_id: null, position: 0, created_at: AT, updated_at: AT, removed_at: null, ...extra,
})
const insert = (values: Row): void => {
  journal.prepare(`INSERT INTO chart_levels (id, account_id, symbol, day, price_scaled, upper_scaled, price_scale, label, kind, kept, source_card_id, position, created_at, updated_at, removed_at)
    VALUES (@id, @account_id, @symbol, @day, @price_scaled, @upper_scaled, @price_scale, @label, @kind, @kept, @source_card_id, @position, @created_at, @updated_at, @removed_at)`).run(values)
}
const count = (): number => (journal.prepare('SELECT COUNT(*) AS n FROM chart_levels').get() as { n: number }).n
const schemaOf = (): { type: string; name: string; sql: string | null }[] =>
  journal.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all() as { type: string; name: string; sql: string | null }[]
const nul = String.fromCharCode(0)

describe('0089 on a journal that already exists', () => {
  it('is the one after 0088', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all.indexOf(MIGRATION)).toBe(all.indexOf('0088_pause1.sql') + 1)
  })

  it('adds one table and two indexes, widens plan_chart_lines, and changes nothing else', () => {
    const before = schemaOf()
    apply()
    const after = schemaOf()
    const added = after.filter((object) => !before.some((old) => old.name === object.name))
    expect(added.map((object) => `${object.type} ${object.name}`)).toEqual(['index idx_chart_levels_account_symbol_day', 'index idx_chart_levels_source_card', 'table chart_levels'])
    const changed = after.filter((object) => before.some((old) => old.name === object.name && old.sql !== object.sql))
    expect(changed.map((object) => object.name)).toEqual(['plan_chart_lines'])
    expect(before.filter((old) => !after.some((object) => object.name === old.name))).toEqual([])
  })

  it('reads 0 in both new flags on every plan_chart_lines row it already held \u2014 no row moved', () => {
    const plan = insertCardBefore0091(journal, makeCard(accountId, { kind: 'PLAN', day: '2026-12-03', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 364_050, stop_price_scaled: 363_000, target_price_scaled: 366_000 }))
    journal.prepare('INSERT INTO plan_chart_lines (card_id, show_entry, show_stop, show_target, set_at) VALUES (?, 0, 1, 1, ?)').run(plan.id, AT)
    apply()
    expect(journal.prepare('SELECT * FROM plan_chart_lines').all()).toEqual([{ card_id: plan.id, show_entry: 0, show_stop: 1, show_target: 1, set_at: AT, show_cancel: 0, show_invalidation: 0 }])
  })
})

describe('plan_chart_lines’ two new flags', () => {
  beforeEach(apply)
  const plan = (): string => insertCardBefore0091(journal, makeCard(accountId, { kind: 'PLAN', day: '2026-12-03', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 364_050 })).id
  const put = (card: string, flags: string): void => {
    journal.prepare(`INSERT INTO plan_chart_lines (card_id, show_entry, show_stop, show_target, show_cancel, show_invalidation, set_at) VALUES (?, ${flags}, ?)`).run(card, AT)
  }

  it('are flags \u2014 0 or 1, never another value', () => {
    expect(() => { put(plan(), '1, 1, 1, 2, 0') }).toThrow(/chart_lines_cancel_is_a_flag/)
    expect(() => { put(plan(), '1, 1, 1, 0, -1') }).toThrow(/chart_lines_invalidation_is_a_flag/)
  })

  it('stand beside a plan whose three price lines are all on (the plan goes off, its two lines stay), and never stand for none', () => {
    put(plan(), '1, 1, 1, 1, 0')
    put(plan(), '1, 1, 1, 0, 1')
    expect(() => { put(plan(), '0, 0, 0, 1, 1') }).toThrow(/chart_lines_one_price_line_on/)
  })
})

describe('chart_levels \u2014 every rule its own refusal', () => {
  beforeEach(apply)

  it('takes his line, his zone, a kept level, a removed one, an instant without its milliseconds', () => {
    insert(row())
    insert(row({ price_scaled: 362_500, upper_scaled: 362_890, kind: 'ZONE', label: 'ناحیه\u0654 فروش', position: 1 }))
    insert(row({ kept: 1, kind: 'SUPPORT', label: '' }))
    insert(row({ removed_at: '2026-12-03T06:30:00Z', created_at: '2026-12-03T06:30:00Z', updated_at: '2026-12-03T06:30:00Z' }))
    insert(row({ symbol: 'US30', price_scaled: 445_125, price_scale: 10, label: 'RN' }))
    expect(count()).toBe(5)
  })

  it('keeps the multiplier, a power of ten \u2014 100 and 1000 (two brokers, one symbol) in, 2 out', () => {
    insert(row({ price_scale: 1000, price_scaled: 3_640_505 }))
    expect(() => { insert(row({ price_scale: 2 })) }).toThrow(/chart_level_scale_is_a_power_of_ten/)
    expect(() => { insert(row({ price_scale: 0 })) }).toThrow(/chart_level_scale_is_a_power_of_ten/)
  })

  it('holds a price as a positive integer, never a REAL', () => {
    expect(() => { insert(row({ price_scaled: 3640.5 })) }).toThrow(/chart_level_price_is_a_positive_integer/)
    expect(() => { insert(row({ price_scaled: 0 })) }).toThrow(/chart_level_price_is_a_positive_integer/)
  })

  it('holds a zone with its upper edge above its price \u2014 equal or below is refused', () => {
    expect(() => { insert(row({ upper_scaled: 364_050 })) }).toThrow(/chart_level_upper_is_above_its_price/)
    expect(() => { insert(row({ upper_scaled: 364_000 })) }).toThrow(/chart_level_upper_is_above_its_price/)
    expect(() => { insert(row({ upper_scaled: 364_100.5 })) }).toThrow(/chart_level_upper_is_above_its_price/)
  })

  it('holds a label as one clean line of 120 characters at most, ZWNJ inside', () => {
    insert(row({ label: 'س'.repeat(120) }))
    insert(row({ label: 'پس\u200cگرفته\u200cشده' }))
    for (const label of ['س'.repeat(121), 'a\tb', 'a\nb', 'a\rb', ' leading', 'trailing ', `a${nul}\nb`, 'a\u0085b', 'a\u007fb', 'a\u2028b', 'a\u2029b']) {
      expect(() => { insert(row({ label })) }, JSON.stringify(label)).toThrow(/chart_level_label_is_one_clean_line/)
    }
  })

  it('knows four kinds, and none', () => {
    for (const kind of ['RESISTANCE', 'SUPPORT', 'ZONE', 'NOTE', null]) insert(row({ kind }))
    expect(() => { insert(row({ kind: 'LEVEL' })) }).toThrow(/chart_level_kind_is_known/)
  })

  it('holds kept as a flag, a position as a count, a day as a real day, an id as an id', () => {
    expect(() => { insert(row({ kept: 2 })) }).toThrow(/chart_level_kept_is_a_flag/)
    expect(() => { insert(row({ position: -1 })) }).toThrow(/chart_level_position_is_a_count/)
    expect(() => { insert(row({ position: 1.5 })) }).toThrow(/chart_level_position_is_a_count/)
    expect(() => { insert(row({ day: '2026-02-30' })) }).toThrow(/chart_level_day_is_a_day/)
    expect(() => { insert(row({ day: '2026-12-3' })) }).toThrow(/chart_level_day_is_a_day/)
    expect(() => { insert(row({ id: randomUUID().slice(1) })) }).toThrow(/chart_level_id_is_an_id/)
  })

  it('holds every instant in UTC, 20 or 24 characters, nothing after a NUL, and never before the level was drawn', () => {
    for (const created_at of ['2026-12-03T06:30:00.0000Z', '2026-12-03T10:00:00+03:30', '2026-12-03T06:30:00.000', `2026-12-03T06:30:00Z${nul}x`]) {
      expect(() => { insert(row({ created_at, updated_at: '2026-12-03T07:00:00.000Z' })) }, created_at).toThrow(/chart_level_created_is_utc/)
    }
    expect(() => { insert(row({ updated_at: '2026-12-03T06:29:59.999Z' })) }).toThrow(/chart_level_updated_is_utc_and_not_before_it/)
    expect(() => { insert(row({ removed_at: '2026-12-03T06:29:59.999Z' })) }).toThrow(/chart_level_removed_is_utc_and_not_before_it/)
    insert(row({ updated_at: AT, removed_at: AT }))
  })

  it('belongs to an account, on a symbol that account defines', () => {
    expect(() => { insert(row({ symbol: 'EURUSD' })) }).toThrow(/FOREIGN KEY/)
    expect(() => { insert(row({ account_id: randomUUID() })) }).toThrow(/FOREIGN KEY/)
  })
})

describe('chart_levels \u2014 what goes, and with what', () => {
  beforeEach(apply)

  it('goes with its account \u2014 only its own \u2014 and its instruments with it, in one statement', () => {
    insert(row())
    insert(row({ account_id: otherId }))
    deleteAccount(journal, temp.mediaRoot, accountId)
    expect(journal.prepare('SELECT account_id FROM chart_levels').all()).toEqual([{ account_id: otherId }])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('is counted for the account’s delete while not removed \u2014 a level he removed is not one he would lose (rule 6)', () => {
    insert(row())
    insert(row({ price_scaled: 362_500, upper_scaled: 362_890, kind: 'ZONE', position: 1 }))
    insert(row({ position: 2, removed_at: AT }))
    insert(row({ account_id: otherId }))
    expect(countAccountChildren(journal, accountId)).toMatchObject({ chart_levels: 2 })
    expect(deleteAccount(journal, temp.mediaRoot, accountId)).toMatchObject({ chart_levels: 2 })
  })

  it('keeps an instrument it stands on \u2014 no instrument is deleted from under a level', () => {
    insert(row())
    expect(() => journal.prepare("DELETE FROM instruments WHERE account_id = ? AND symbol = 'XAUUSD'").run(accountId)).toThrow(/FOREIGN KEY/)
  })

  it('outlives the card it came from: a card in the bin keeps the link, a card destroyed leaves it empty', () => {
    migrateDeliberately(journal) // today's bin code runs on today's schema: a card has 0091's two columns
    const card = createCard(journal, makeCard(accountId, { kind: 'ANALYSIS', day: '2026-12-03' }), BY_OWNER)
    const level = row({ source_card_id: card.id })
    insert(level)
    deleteCard(journal, card.id, '2026-12-03T10:05:00+03:30')
    expect(journal.prepare('SELECT source_card_id FROM chart_levels WHERE id = ?').get(level.id)).toEqual({ source_card_id: card.id })
    expect(deleteCardPermanently(journal, temp.mediaRoot, card.id, () => undefined)).not.toBeNull()
    expect(journal.prepare('SELECT source_card_id FROM chart_levels WHERE id = ?').get(level.id)).toEqual({ source_card_id: null })
  })

  it('serves the file’s read, the cascade and the card’s SET NULL by its two indexes', () => {
    const plan = (sql: string): string => (journal.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((step) => step.detail).join(' | ')
    expect(plan("SELECT id FROM chart_levels WHERE account_id = 'a' AND symbol = 'XAUUSD' AND (day = '2026-12-03' OR kept = 1)")).toMatch(/idx_chart_levels_account_symbol_day/)
    expect(plan("SELECT id FROM chart_levels WHERE source_card_id = 'c'")).toMatch(/idx_chart_levels_source_card/)
  })
})
