import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { AiQualityLabelSchema } from '../../shared/schemas/ai-quality-label.ts'
import { PlanConditionEventSchema } from '../../shared/schemas/plan-condition.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { addPlanConditionEvent, listPlanConditionsOfDay } from '../repository/plan-condition-events.ts'
import { insertCardBefore0054 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCardOfKind, POSITION, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0053 on a journal that already exists** (SIG-A engine, D-860), and its two tables' guarantees held at the
 * table: raw SQL for every CHECK — a restore inserts rows directly, and the constraint is the guarantee — with the
 * schema refusing each of the same rows, so the two can never drift apart.
 */
const MIGRATION = '0053_siga_engine.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
// A journal migrated by hand has no instrument defined: the plan holds no position, which nothing here reads.
const NO_POSITION = Object.fromEntries(Object.keys(POSITION).map((column) => [column, null]))
const NEW = ['plan_condition_events', 'ai_quality_labels', 'idx_plan_condition_events_day', 'idx_ai_quality_labels_day']

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let planId: string
let signalId: string
let messageId: string

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

const insert = (table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0053-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0052.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  planId = insertCardBefore0054(journal, makeCardOfKind(accountId, CARD_KINDS.PLAN, { day: '2026-10-06', ...NO_POSITION })).id
  signalId = testId('signal')
  insert('signals', {
    id: signalId, account_id: accountId, symbol: 'XAUUSD', signal_time: Date.UTC(2026, 9, 6, 12, 15) / 1000, broker_day: '2026-10-06', side: 'LONG',
    e1_scaled: 4_155_155, sl_scaled: 4_148_000, tp_scaled: 4_170_000, atr_scaled: 3_000, price_scale: 1000, broker_offset_minutes: 180,
    context_in_force: 'UP', news_blocked: 0, status: 'SHADOW', detected_at: INSTANT,
  })
  const threadId = testId('thread')
  insert('ai_threads', { id: threadId, account_id: accountId, broker_day: '2026-10-06', created_at: INSTANT })
  messageId = testId('message')
  insert('ai_messages', {
    id: messageId, thread_id: threadId, seq: 1, role: 'AI', body: '```quality\n{}\n```', image_count: 0, gate: 'EVENING', model: 'claude-sonnet-5-5',
    input_tokens: 900, output_tokens: 120, outcome: 'ANSWERED', saved_card_id: null, created_at: INSTANT,
  })
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`(CHECK|UNIQUE) constraint failed: ${constraint}`)
const FIRED = Date.UTC(2026, 9, 6, 12, 15) / 1000

const eventRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: testId('event'), account_id: accountId, card_id: planId, symbol: 'XAUUSD', side: 'LONG', condition: 'INVALIDATION', invalidation_kind: 'M5_CLOSE_BEYOND',
  fired_time: FIRED, bar_time: FIRED - 300, level_scaled: 4_151_000, price_scaled: 4_150_005, price_scale: 1000, broker_offset_minutes: 180,
  broker_day: '2026-10-06', detected_at: INSTANT, ...over,
})
const labelRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: testId('label'), account_id: accountId, broker_day: '2026-10-06', signal_id: signalId, card_id: null, label: 'HIGH',
  why: 'هم‌جهت با ترند صبح و دور از خبر.', message_id: messageId, labelled_at: INSTANT, ...over,
})

describe('0053 on a journal that already exists', () => {
  it('is the one after 0052', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0052_siga.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0052_siga.sql')
  })

  it('keeps every account, card and table as it was, and starts both tables empty', () => {
    const tables = (): unknown => journal.prepare(`SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT IN (${NEW.map(() => '?').join(', ')}) AND name NOT LIKE 'sqlite_autoindex_plan_condition_events%' AND name NOT LIKE 'sqlite_autoindex_ai_quality_labels%' ORDER BY name`).all(...NEW)
    const before = [listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]
    apply()
    expect([listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]).toEqual(before)
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM plan_condition_events) AS e, (SELECT COUNT(*) FROM ai_quality_labels) AS l').get()).toEqual({ e: 0, l: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('plan_condition_events — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it.each([
    ['an M5 invalidation', {}],
    ['a trade beyond a SHORT\'s level', { side: 'SHORT', invalidation_kind: 'TRADES_BEYOND', price_scaled: 4_152_000, bar_time: FIRED - 60 }],
    ['1R on a LONG, at the level', { condition: 'ONE_R', invalidation_kind: null, bar_time: null, level_scaled: 4_158_000, price_scaled: 4_158_000 }],
    ['leg 2', { condition: 'LEG2', invalidation_kind: null, level_scaled: null, price_scaled: 4_155_155 }],
    ['the exit time', { condition: 'EXIT_BY_TIME', invalidation_kind: null, bar_time: null, level_scaled: null, price_scaled: null }],
  ])('takes %s, which the schema also takes', (_name, over) => {
    insert('plan_condition_events', eventRow(over))
    expect(PlanConditionEventSchema.safeParse(eventRow(over)).success).toBe(true)
  })

  it.each([
    ['plan_condition_id_is_an_id', { id: 'x' }],
    ['plan_condition_symbol_is_a_symbol', { symbol: '' }],
    ['plan_condition_side_is_known', { side: 'BUY' }],
    ['plan_condition_is_known', { condition: 'STOP' }],
    ['plan_condition_invalidation_kind_is_known', { invalidation_kind: 'CLOSE' }],
    ['plan_condition_fired_time_is_a_minute', { fired_time: FIRED + 30 }],
    ['plan_condition_bar_time_is_a_minute', { bar_time: FIRED }],
    ['plan_condition_bar_time_is_a_minute', { bar_time: FIRED - 330 }],
    ['plan_condition_level_is_a_price', { level_scaled: 0 }],
    ['plan_condition_price_is_a_price', { price_scaled: -1 }],
    ['plan_condition_scale_is_a_power_of_ten', { price_scale: 256 }],
    ['plan_condition_offset_is_a_quarter_hour', { broker_offset_minutes: 181 }],
    ['plan_condition_day_is_its_minutes_day', { broker_day: '2026-10-05' }],
    ['plan_condition_detected_at_is_an_instant', { detected_at: '12:15' }],
    ['plan_condition_kind_goes_with_an_invalidation', { invalidation_kind: null }],
    ['plan_condition_kind_goes_with_an_invalidation', { condition: 'LEG2', level_scaled: null }],
    ['plan_condition_bar_goes_with_a_bar_rule', { bar_time: null }],
    ['plan_condition_bar_goes_with_a_bar_rule', { condition: 'EXIT_BY_TIME', invalidation_kind: null, level_scaled: null, price_scaled: null }],
    ['plan_condition_level_goes_with_a_level_rule', { condition: 'LEG2', invalidation_kind: null }],
    ['plan_condition_level_goes_with_a_level_rule', { level_scaled: null }],
    ['plan_condition_price_goes_with_a_market_rule', { condition: 'EXIT_BY_TIME', invalidation_kind: null, bar_time: null, level_scaled: null }],
    ['plan_condition_price_goes_with_a_market_rule', { price_scaled: null }],
    ['plan_condition_price_is_beyond_its_level', { price_scaled: 4_151_000 }],
    ['plan_condition_price_is_beyond_its_level', { side: 'SHORT' }],
    ['plan_condition_price_is_beyond_its_level', { condition: 'ONE_R', invalidation_kind: null, bar_time: null, level_scaled: 4_158_000, price_scaled: 4_157_999 }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert('plan_condition_events', eventRow(over)) }).toThrow(refusedBy(constraint))
    expect(PlanConditionEventSchema.safeParse(eventRow(over)).success).toBe(false)
  })

  it('holds one row per plan and condition — and the repository says the second was not new', () => {
    migrateDeliberately(journal) // the repository names today's columns (0079's `cancel_when`): the journal brought to the latest
    expect(addPlanConditionEvent(journal, PlanConditionEventSchema.parse(eventRow()))).toBe(true)
    expect(addPlanConditionEvent(journal, PlanConditionEventSchema.parse(eventRow({ id: testId('again'), fired_time: FIRED + 300, bar_time: FIRED, broker_day: '2026-10-06' })))).toBe(false)
    expect(() => { insert('plan_condition_events', eventRow({ id: testId('raw') })) }).toThrow(/UNIQUE constraint failed/)
    expect(listPlanConditionsOfDay(journal, accountId, '2026-10-06').map((event) => event.fired_time)).toEqual([FIRED])
  })
})

describe('ai_quality_labels — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a label on a signal and one on a plan, which the schema also takes', () => {
    insert('ai_quality_labels', labelRow())
    insert('ai_quality_labels', labelRow({ id: testId('plan'), signal_id: null, card_id: planId, label: 'LOW' }))
    expect(AiQualityLabelSchema.safeParse(labelRow()).success).toBe(true)
  })

  it.each([
    ['ai_quality_label_id_is_an_id', { id: 'x' }],
    ['ai_quality_label_day_is_a_day', { broker_day: '6 Oct' }],
    ['ai_quality_label_is_known', { label: 'MEDIUM' }],
    ['ai_quality_label_why_is_one_sentence', { why: '' }],
    ['ai_quality_label_why_is_one_sentence', { why: 'ب'.repeat(201) }],
    ['ai_quality_label_labelled_at_is_an_instant', { labelled_at: 'yesterday' }],
    ['ai_quality_label_is_on_one_thing', { card_id: 'placeholder' }],
    ['ai_quality_label_is_on_one_thing', { signal_id: null }],
  ])('refuses a row breaking %s', (constraint, over) => {
    const row = labelRow(over)
    if (row.card_id === 'placeholder') row.card_id = planId
    expect(() => { insert('ai_quality_labels', row) }).toThrow(refusedBy(constraint))
    expect(AiQualityLabelSchema.safeParse(row).success).toBe(false)
  })

  it('takes 200 Farsi characters, as SQLite and the schema both count them', () => {
    insert('ai_quality_labels', labelRow({ why: 'ب'.repeat(200) }))
    expect(AiQualityLabelSchema.safeParse(labelRow({ why: 'ب'.repeat(200) })).success).toBe(true)
  })

  it('holds one label per signal and one per plan: never relabelled', () => {
    insert('ai_quality_labels', labelRow())
    expect(() => { insert('ai_quality_labels', labelRow({ id: testId('again'), label: 'LOW' })) }).toThrow(refusedBy('ai_quality_labels.signal_id'))
    insert('ai_quality_labels', labelRow({ id: testId('plan'), signal_id: null, card_id: planId }))
    expect(() => { insert('ai_quality_labels', labelRow({ id: testId('plan2'), signal_id: null, card_id: planId })) }).toThrow(refusedBy('ai_quality_labels.card_id'))
  })
})

describe('both go with what they are about', () => {
  // Today's delete code runs on today's schema: the journal is brought on through every migration after this one.
  beforeEach(() => { apply(); migrateDeliberately(journal) })

  it('a plan\'s delete is a mark: what fired on it and its label stay, to come back with it (rule 5)', () => {
    insert('plan_condition_events', eventRow())
    insert('ai_quality_labels', labelRow({ signal_id: null, card_id: planId }))
    expect(deleteCard(journal, planId, INSTANT)).toBe(0)
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM plan_condition_events) AS e, (SELECT COUNT(*) FROM ai_quality_labels) AS l').get()).toEqual({ e: 1, l: 1 })
  })

  it('a plan destroyed for good takes what fired on it and its label with it (D-224), and nothing dangles', () => {
    insert('plan_condition_events', eventRow())
    insert('ai_quality_labels', labelRow({ signal_id: null, card_id: planId }))
    insert('ai_quality_labels', labelRow({ id: testId('on-signal') }))
    expect(deleteCard(journal, planId, INSTANT)).toBe(0)
    expect(deleteCardPermanently(journal, temp.mediaRoot, planId)).toEqual({ images: 0 })
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM plan_condition_events) AS e, (SELECT COUNT(*) FROM ai_quality_labels) AS l').get()).toEqual({ e: 0, l: 1 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('the account\'s delete removes both, and nothing else is left behind', () => {
    insert('plan_condition_events', eventRow())
    insert('ai_quality_labels', labelRow())
    insert('ai_quality_labels', labelRow({ id: testId('plan'), signal_id: null, card_id: planId }))
    expect(deleteAccount(journal, temp.mediaRoot, accountId)).not.toBeNull()
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM plan_condition_events) AS e, (SELECT COUNT(*) FROM ai_quality_labels) AS l').get()).toEqual({ e: 0, l: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
