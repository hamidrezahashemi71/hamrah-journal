import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { createCard } from '../repository/cards.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { insertCardBefore0036 } from '../test-support/cards-before-0026.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0032 against a journal that already has accounts and cards in it** (5L-D, D-551…D-553), and the three
 * tables' own guarantees held at the table: raw SQL for every CHECK, because a restore inserts rows directly and the
 * constraint is the guarantee. Every constraint is named, so `refusedBy` says which one fired.
 */
const MIGRATION = '0032_price_alerts_news_telegram.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0032-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0031.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

const alertRow = (accountId: string, over: Record<string, unknown> = {}) => ({
  id: testId('price'), account_id: accountId, symbol: 'XAUUSD', price_scaled: 335_840, price_scale: 100, direction: 'up', approach: 'from_below',
  note: 'سقف دیروز', card_id: null, multi_day: 0, state: 'armed', armed_count: 1, armed_broker_day: '2026-10-14', fired_at: null,
  fired_quote_scaled: null, created_at: INSTANT, ...over,
})

describe('0032 on a journal that already exists', () => {
  it('is the one after 0031, and the one before 0033', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0031_day_reviews.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0033_day_contexts.sql')
  })

  /** 0032 alters no table: every account and every card reads back byte for byte, and the three new tables start empty. */
  it('keeps every account and every card exactly as they were, and starts the three new tables empty', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    insertCardBefore0036(journal, makeCard(account.id))
    const everything = (): unknown[] => [listAccounts(journal), journal.prepare('SELECT * FROM cards ORDER BY id').all()]
    const before = everything()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(everything()).toEqual(before)
    for (const table of ['price_alerts', 'news_ignores', 'telegram_sends']) {
      expect(journal.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).toEqual({ n: 0 })
    }
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('price_alerts, at the table', () => {
  const raw = (over: Record<string, unknown>): void => {
    insert(temp.db, 'price_alerts', alertRow(createAccount(temp.db, makeAccount()).id, over))
  }

  it.each([
    ['an up alert, armed', {}],
    ['a down alert', { direction: 'down', approach: 'from_above' }],
    ['an either alert not yet seen against a quote', { direction: 'either', approach: null }],
    ['a fired alert with its time and price', { state: 'fired', fired_at: INSTANT, fired_quote_scaled: 335_842 }],
    ['a three-decimal level', { price_scaled: 3_358_420, price_scale: 1000 }],
    ['an empty note, «چندروزه»', { note: '', multi_day: 1 }],
    ['sixty characters of Farsi', { note: 'ص'.repeat(60) }],
  ])('takes %s', (_label, values) => {
    expect(() => { raw(values) }).not.toThrow()
  })

  it.each([
    ['price_alert_id_is_an_id', { id: 'short' }],
    ['price_alert_symbol_is_a_symbol', { symbol: 'xauusd' }],
    ['price_alert_price_is_a_positive_integer', { price_scaled: 0 }],
    ['price_alert_price_is_a_positive_integer', { price_scaled: 3358.4 }],
    ['price_alert_scale_is_a_power_of_ten', { price_scale: 50 }],
    ['price_alert_direction_is_known', { direction: 'sideways' }],
    ['price_alert_approach_is_known', { direction: 'either', approach: 'from_left' }],
    ['price_alert_approach_follows_direction', { direction: 'up', approach: 'from_above' }],
    ['price_alert_approach_follows_direction', { direction: 'down', approach: null }],
    ['price_alert_note_is_one_short_line', { note: 'x'.repeat(61) }],
    ['price_alert_note_is_one_short_line', { note: 'two\nlines' }],
    ['price_alert_note_is_one_short_line', { note: ' padded' }],
    ['price_alert_multi_day_is_a_flag', { multi_day: 2 }],
    ['price_alert_state_is_known', { state: 'snoozed' }],
    ['price_alert_armed_count_is_positive', { armed_count: 0 }],
    ['price_alert_armed_day_is_a_day', { armed_broker_day: '14 Oct' }],
    ['price_alert_fired_at_is_an_instant', { state: 'fired', fired_at: '2026-10-14', fired_quote_scaled: 1 }],
    ['price_alert_fired_quote_is_a_positive_integer', { state: 'fired', fired_at: INSTANT, fired_quote_scaled: -1 }],
    ['price_alert_created_at_is_an_instant', { created_at: 'today' }],
    ['price_alert_fired_has_its_facts', { state: 'fired' }],
    ['price_alert_fired_has_its_facts', { fired_at: INSTANT, fired_quote_scaled: 1 }],
    ['price_alert_fired_has_its_facts', { direction: 'either', approach: null, state: 'fired', fired_at: INSTANT, fired_quote_scaled: 1 }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { raw(values) }).toThrow(refusedBy(constraint))
  })

  it('goes with its account, and loses only the link when its card is removed', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = makeCard(account.id)
    createCard(temp.db, card, { by: 'owner' })
    const row = alertRow(account.id, { card_id: card.id })
    insert(temp.db, 'price_alerts', row)
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(card.id)
    expect(temp.db.prepare('SELECT card_id FROM price_alerts WHERE id = ?').get(row.id)).toEqual({ card_id: null })
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM price_alerts').get()).toEqual({ n: 0 })
  })
})

describe('news_ignores, at the table', () => {
  const row = (accountId: string, over: Record<string, unknown> = {}) => ({ account_id: accountId, value_id: '1001', broker_day: '2026-10-14', created_at: INSTANT, ...over })

  it.each([
    ['news_ignore_value_id_is_an_id', { value_id: 'NFP' }],
    ['news_ignore_value_id_is_an_id', { value_id: '' }],
    ['news_ignore_broker_day_is_a_day', { broker_day: 'today' }],
    ['news_ignore_created_at_is_an_instant', { created_at: '2026-10-14' }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { insert(temp.db, 'news_ignores', row(createAccount(temp.db, makeAccount()).id, values)) }).toThrow(refusedBy(constraint))
  })

  it('holds one mark per release, and goes with its account', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, 'news_ignores', row(account.id))
    expect(() => { insert(temp.db, 'news_ignores', row(account.id)) }).toThrow(/UNIQUE constraint failed/)
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM news_ignores').get()).toEqual({ n: 0 })
  })
})

describe('telegram_sends, at the table', () => {
  const alertOf = (accountId: string): string => {
    const id = testId('alert')
    recordAlert(temp.db, {
      id, account_id: accountId, rule: 'R24', level: 2, subject: 'PRICE:x', step: 1, broker_day: '2026-10-14', broker_time: '2026-10-14T10:00:00',
      day: '2026-10-14', occurred_at: INSTANT, measured: {},
    })
    return id
  }
  const raw = (over: Record<string, unknown>): void => {
    insert(temp.db, 'telegram_sends', { alert_id: alertOf(createAccount(temp.db, makeAccount()).id), state: 'pending', attempts: 0, next_at: INSTANT, error: null, updated_at: INSTANT, ...over })
  }

  it.each([
    ['pending, not tried', {}],
    ['pending, its retry due', { attempts: 1 }],
    ['sent', { state: 'sent', attempts: 1, next_at: null }],
    ['failed after two tries', { state: 'failed', attempts: 2, next_at: null, error: 'Telegram answered 401' }],
  ])('takes a row %s', (_label, values) => {
    expect(() => { raw(values) }).not.toThrow()
  })

  it.each([
    ['telegram_state_is_known', { state: 'queued' }],
    ['telegram_attempts_are_at_most_two', { attempts: 3 }],
    ['telegram_next_at_is_an_instant', { next_at: 'soon' }],
    ['telegram_error_is_short', { state: 'failed', attempts: 2, next_at: null, error: 'x'.repeat(201) }],
    ['telegram_state_has_its_facts', { next_at: null }],
    ['telegram_state_has_its_facts', { state: 'sent', attempts: 0, next_at: null }],
    ['telegram_state_has_its_facts', { state: 'failed', attempts: 1, next_at: null, error: 'x' }],
    ['telegram_state_has_its_facts', { state: 'failed', attempts: 2, next_at: null, error: null }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { raw(values) }).toThrow(refusedBy(constraint))
  })

  it('refuses a send of no alert — a NULL key, which a TEXT primary key would otherwise take', () => {
    expect(() => { raw({ alert_id: null }) }).toThrow(/NOT NULL constraint failed: telegram_sends.alert_id/)
  })

  it('goes with its alert, and the alert with its account', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, 'telegram_sends', { alert_id: alertOf(account.id), state: 'pending', attempts: 0, next_at: INSTANT, error: null, updated_at: INSTANT })
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM telegram_sends').get()).toEqual({ n: 0 })
  })
})
