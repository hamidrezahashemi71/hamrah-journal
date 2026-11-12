import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { cardBefore0068, insertCardBefore0068 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0068 on a journal that already exists** (UX-8 group A, D-978, D-979): three columns added, NULL on every
 * row, every other column as it was. The table holds each rule itself: «تریگر زد» only on a #plan, in UTC; `AUTO_1R`
 * only on a #plan whose target is exactly `2·entry − stop` with the stop on the losing side; the run's close a price.
 * Red-proof, against this file alone: `auto_1r_target_is_one_r` dropped from 0068 — the off-by-one target was taken.
 */
const MIGRATION = '0068_ux8.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let planId: string
let noteId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0068-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0067.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal) // XAUUSD for the priced #plan (the fixture's pre-0027 definitions)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  planId = insertCardBefore0068(journal, makeCard(accountId, {
    kind: 'PLAN', body: 'OR-H buy', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 413_419, stop_price_scaled: 412_992, target_price_scaled: null,
  })).id
  noteId = insertCardBefore0068(journal, makeCard(accountId, { body: 'Higher low.' })).id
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
const cards = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM cards ORDER BY id').all() as Record<string, unknown>[]
/** A card written into the journal after 0068, raw — its columns as `makeCard` gives them, these few over them. */
function insertCardBefore0068OrLater(over: Record<string, unknown>): string {
  const row = { ...cardBefore0068(cards().find((card) => card.id === noteId) ?? {}), trigger_required: null, triggered_at: null, target_rule: null, ref: null, id: testId(`c${String(Math.random()).slice(2, 8)}`), ...over }
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  return String(row.id)
}
const set = (id: string, columns: Record<string, unknown>): void => {
  journal.prepare(`UPDATE cards SET ${Object.keys(columns).map((column) => `${column} = @${column}`).join(', ')} WHERE id = @id`).run({ ...columns, id })
}
const run = (close: number | null): void => {
  journal.prepare(`INSERT INTO prep_runs (id, account_id, broker_day, symbol, label, ratio_bp, move_atr_hundredths, atr5_scaled, atr1_scaled, m5_bars,
      computed_at_broker, imported_at, source, card_id, close_last_scaled)
    VALUES (@id, @account, '2026-11-11', @symbol, 'UP', 7000, 450, 427, 162, 102, '2026-11-11T09:30:00', '2026-11-11T07:31:00Z', 'indicator', NULL, @close)`)
    .run({ id: testId(`run${String(close)}`), account: accountId, symbol: close === null ? 'EURUSD' : `X${String(close).slice(0, 5)}`, close })
}

describe('0068 on a journal that already exists', () => {
  it('is the one after 0067', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0067_note1b.sql')
  })

  it('keeps every card as it was, both new columns null', () => {
    const before = cards()
    apply()
    expect(cards().map((card) => cardBefore0068(card))).toEqual(before)
    expect(cards().map((card) => [card.trigger_required, card.triggered_at, card.target_rule])).toEqual([[null, null, null], [null, null, null]])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('a prep plan’s trigger — trigger_required and triggered_at', () => {
  const required = (): string => insertCardBefore0068OrLater({ kind: 'PLAN', body: 'PDH sell', symbol: 'XAUUSD', direction: 'SHORT', trigger_required: 1 })

  it('trigger_required is 1 on a #plan or nothing, and written once — no update changes it, either way', () => {
    apply()
    const prep = required()
    expect(() => { set(prep, { trigger_required: null }) }).toThrow(/cards\.trigger_required is written once/)
    expect(() => { set(planId, { trigger_required: 1 }) }).toThrow(/cards\.trigger_required is written once/)
    expect(() => { insertCardBefore0068OrLater({ kind: 'PLAN', body: 'x', trigger_required: 2 }) }).toThrow(/CHECK constraint failed: trigger_required_is_one/)
    expect(() => { insertCardBefore0068OrLater({ kind: 'NOTE', body: 'x', trigger_required: 1 }) }).toThrow(/CHECK constraint failed: trigger_required_only_on_a_plan/)
  })

  it('triggered_at takes a UTC instant only where the plan requires it', () => {
    apply()
    const prep = required()
    set(prep, { triggered_at: '2026-11-11T08:12:00.000Z' })
    set(prep, { triggered_at: null })
    expect(() => { set(planId, { triggered_at: '2026-11-11T08:12:00.000Z' }) }).toThrow(/CHECK constraint failed: triggered_only_where_required/)
    expect(() => { set(noteId, { triggered_at: '2026-11-11T08:12:00.000Z' }) }).toThrow(/CHECK constraint failed: triggered_only_where_required/)
    expect(() => { set(prep, { triggered_at: '2026-11-11T11:42:00+03:30' }) }).toThrow(/CHECK constraint failed: triggered_at_is_utc/)
    expect(() => { set(prep, { triggered_at: 'soon' }) }).toThrow(/CHECK constraint failed: triggered_at_is_utc/)
  })
})

describe('the automatic 1R target — target_rule', () => {
  it('holds on a LONG whose target is 2·entry − stop, and on a SHORT the other way round', () => {
    apply()
    set(planId, { target_price_scaled: 413_846, target_rule: 'AUTO_1R' })
    set(planId, { direction: 'SHORT', stop_price_scaled: 413_846, target_price_scaled: 412_992, target_rule: 'AUTO_1R' })
    expect(cards().find((card) => card.id === planId)).toMatchObject({ target_rule: 'AUTO_1R', target_price_scaled: 412_992 })
  })

  it('refuses a target one point off, a stop on the winning side, a missing figure, another word, and another kind', () => {
    apply()
    const oneR = /CHECK constraint failed: auto_1r_target_is_one_r/
    expect(() => { set(planId, { target_price_scaled: 413_847, target_rule: 'AUTO_1R' }) }).toThrow(oneR)
    expect(() => { set(planId, { stop_price_scaled: 413_846, target_price_scaled: 412_992, target_rule: 'AUTO_1R' }) }).toThrow(oneR)
    expect(() => { set(planId, { target_rule: 'AUTO_1R' }) }).toThrow(oneR)
    // A CHECK passes on NULL: a plan with no side must still be refused, not waved through (IS, not =).
    expect(() => { set(planId, { direction: null, target_price_scaled: 413_846, target_rule: 'AUTO_1R' }) }).toThrow(oneR)
    expect(() => { set(planId, { target_price_scaled: 413_846, target_rule: 'AUTO_2R' }) }).toThrow(/CHECK constraint failed: target_rule_is_known/)
    expect(() => { set(noteId, { target_rule: 'AUTO_1R' }) }).toThrow(/CHECK constraint failed: target_rule_only_on_a_plan/)
  })

  it('refuses any later write that moves a marked target off 1R — the repository clears the mark first', () => {
    apply()
    set(planId, { target_price_scaled: 413_846, target_rule: 'AUTO_1R' })
    expect(() => { set(planId, { entry_price_scaled: 413_500 }) }).toThrow(/CHECK constraint failed: auto_1r_target_is_one_r/)
    set(planId, { entry_price_scaled: 413_500, target_rule: null })
  })
})

describe('the prep run’s 09:30 close — close_last_scaled', () => {
  it('is null for a run from before, and a positive price when the indicator wrote it', () => {
    apply()
    run(null)
    run(410_013)
    expect(journal.prepare('SELECT close_last_scaled FROM prep_runs ORDER BY close_last_scaled').all()).toEqual([{ close_last_scaled: null }, { close_last_scaled: 410_013 }])
    expect(() => { run(0) }).toThrow(/CHECK constraint failed: prep_run_close_is_a_price/)
  })
})
