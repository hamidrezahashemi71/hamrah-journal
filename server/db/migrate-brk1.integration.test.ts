import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BreakoutSnapshotSchema } from '../../shared/schemas/breakout.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { cardBefore0054, insertCardBefore0054 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCardOfKind, POSITION, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { POST_STEPS } from './post-steps.ts'

/**
 * **Migration 0054 on a journal that already exists** (BRK-1, D-867…D-871): the journal as it was, the AI-saved analyses
 * given their answer's symbol and nothing else, and `breakout_snapshots`' rules held at the table — raw SQL, as a restore
 * writes — with the schema refusing the same rows.
 */
const MIGRATION = '0054_brk1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const NO_POSITION = Object.fromEntries(Object.keys(POSITION).map((column) => [column, null]))
const NEW = ['breakout_snapshots', 'idx_breakout_snapshots_pending']
const SCENARIO = (symbol: string): string => `خرید از کف.\n\n\`\`\`scenario\n${JSON.stringify({ symbol, direction: 'LONG', entry: '4150.00', stop: '4140.00', target: '4170.00', trigger: 'شکست', invalidation: 'زیر 4140' })}\n\`\`\``

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let planId: string
const analyses: Record<'saved' | 'savedDeleted' | 'noSymbol' | 'oddSymbol' | 'typed', string> = { saved: '', savedDeleted: '', noSymbol: '', oddSymbol: '', typed: '' }

const insert = (table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}
const symbolOf = (id: string): unknown => (journal.prepare('SELECT analysis_symbol FROM cards WHERE id = ?').get(id) as { analysis_symbol: unknown }).analysis_symbol

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0054-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0053.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  planId = insertCardBefore0054(journal, makeCardOfKind(accountId, CARD_KINDS.PLAN, { day: '2026-10-06', ...NO_POSITION })).id
  const threadId = testId('thread')
  insert('ai_threads', { id: threadId, account_id: accountId, broker_day: '2026-10-06', created_at: INSTANT })
  const answers: [keyof typeof analyses, string][] = [['saved', SCENARIO('XAUUSD')], ['savedDeleted', SCENARIO('EURUSD')], ['noSymbol', 'بازار رنج است.'], ['oddSymbol', SCENARIO('xauusd.m')]]
  answers.forEach(([name, body], index) => {
    analyses[name] = insertCardBefore0054(journal, makeCardOfKind(accountId, CARD_KINDS.ANALYSIS, { day: '2026-10-06', body, author: 'AI' })).id
    insert('ai_messages', { id: testId(`q${String(index)}`), thread_id: threadId, seq: 2 * index + 1, role: 'USER', body: 'XAUUSD?', image_count: 0, gate: 'ANY', model: null, input_tokens: 0, output_tokens: 0, outcome: null, saved_card_id: null, created_at: INSTANT })
    insert('ai_messages', { id: testId(`a${String(index)}`), thread_id: threadId, seq: 2 * index + 2, role: 'AI', body, image_count: 0, gate: 'ANY', model: 'claude-sonnet-5-5', input_tokens: 900, output_tokens: 120, outcome: 'ANSWERED', saved_card_id: analyses[name], created_at: INSTANT })
  })
  journal.prepare('UPDATE cards SET deleted_at = ? WHERE id = ?').run(INSTANT, analyses.savedDeleted)
  analyses.typed = insertCardBefore0054(journal, makeCardOfKind(accountId, CARD_KINDS.ANALYSIS, { day: '2026-10-06', body: SCENARIO('XAUUSD') })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

describe('0054 on a journal that already exists', () => {
  it('is the one after 0053', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0053_siga_engine.sql')
  })

  it('keeps every account, card and table as it was — a card gains a NULL column, and no snapshot is back-filled', () => {
    const tables = (): unknown => journal.prepare(`SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT IN (${NEW.map(() => '?').join(', ')}) AND name <> 'cards' AND name NOT LIKE 'sqlite_autoindex_breakout_snapshots%' ORDER BY name`).all(...NEW)
    const cards = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM cards ORDER BY id').all() as Record<string, unknown>[]
    const before = [listAccounts(journal), cards(), tables()] as const
    apply()
    expect(listAccounts(journal)).toEqual(before[0])
    expect(cards().map((card) => cardBefore0054(card))).toEqual(before[1])
    expect(tables()).toEqual(before[2])
    expect(journal.prepare('SELECT COUNT(*) AS n FROM breakout_snapshots').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('gives each analysis saved from an answer that names a symbol that symbol — a deleted one too — and no other', () => {
    apply()
    expect(symbolOf(analyses.saved)).toBe('XAUUSD')
    expect(symbolOf(analyses.savedDeleted)).toBe('EURUSD')
    expect(symbolOf(analyses.noSymbol)).toBeNull()
    expect(symbolOf(analyses.oddSymbol)).toBeNull() // never corrected into a symbol
    expect(symbolOf(analyses.typed)).toBeNull() // his own: the block is in his body, not an answer of Claude's
    expect(journal.prepare('SELECT COUNT(*) AS n FROM card_revisions WHERE card_id IN (?, ?)').get(analyses.saved, analyses.savedDeleted)).toEqual({ n: 0 })
  })

  it('fills once: run again, it changes nothing — and never a symbol he set', () => {
    apply()
    journal.prepare('UPDATE cards SET analysis_symbol = ? WHERE id = ?').run('GBPUSD', analyses.saved)
    POST_STEPS[MIGRATION]?.(journal)
    expect(symbolOf(analyses.saved)).toBe('GBPUSD')
  })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const pending = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ card_id: planId, account_id: accountId, as_of: INSTANT, ...over })
const computed = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  ...pending(), price_scale: 1000, brk_level_scaled: 4_150_000, brk_level_source: 'PLAN_ENTRY', brk_touch_count: 3, brk_compression_bp: 6200,
  brk_overlap_bp: 4000, brk_approach: 'CHANNEL', brk_bar_body_bp: -2500, brk_bar_size_bp: 9000, brk_room_r_hundredths: 240, brk_session: 'LONDON',
  brk_news_minutes: -45, brk_atr_scaled: 3200, brk_computed_at: INSTANT, ...over,
})
const asSchemaRow = (row: Record<string, unknown>): Record<string, unknown> => ({
  price_scale: null, auto_analysis_card_id: null, brk_level_scaled: null, brk_level_source: null, brk_touch_count: null, brk_compression_bp: null,
  brk_overlap_bp: null, brk_approach: null, brk_bar_body_bp: null, brk_bar_size_bp: null, brk_room_r_hundredths: null, brk_session: null,
  brk_news_minutes: null, brk_atr_scaled: null, brk_computed_at: null, brk_outcome: null, brk_outcome_at: null, brk_mfe_r_hundredths: null,
  brk_atr_at_stamp_scaled: null, ...row,
})

describe('breakout_snapshots — its rules held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  // Each row is built when its test runs: the account and the plan are the `beforeEach`'s.
  it.each([['a pending row', () => pending()], ['a computed one', () => computed()], ['one with no level', () => computed({ brk_level_scaled: null, brk_level_source: 'NONE', brk_touch_count: null })]])('takes %s, which the schema also takes', (_name, rowOf) => {
    const row = rowOf()
    insert('breakout_snapshots', row)
    expect(BreakoutSnapshotSchema.safeParse(asSchemaRow(row)).success).toBe(true)
  })

  it.each([
    ['breakout_level_source_is_known', () => computed({ brk_level_source: 'ZONE' })],
    ['breakout_approach_is_known', () => computed({ brk_approach: 'GAP' })],
    ['breakout_session_is_known', () => computed({ brk_session: 'TOKYO' })],
    ['breakout_outcome_is_known', () => computed({ brk_outcome: 'WON', brk_outcome_at: INSTANT })],
    ['breakout_overlap_is_a_share', () => computed({ brk_overlap_bp: 10_001 })],
    ['breakout_body_is_a_signed_share', () => computed({ brk_bar_body_bp: -10_001 })],
    ['breakout_pending_holds_nothing', () => pending({ brk_session: 'LONDON' })],
    ['breakout_pending_holds_nothing', () => pending({ price_scale: 1000 })],
    ['breakout_level_goes_with_its_source', () => computed({ brk_level_source: 'NONE' })],
    ['breakout_level_goes_with_its_source', () => computed({ brk_level_scaled: null, brk_touch_count: null })],
    ['breakout_touches_are_at_a_level', () => computed({ brk_level_scaled: null, brk_level_source: 'NONE' })],
    ['breakout_prices_have_their_scale', () => computed({ price_scale: null })],
    ['breakout_outcome_goes_with_its_instant', () => computed({ brk_outcome: 'FOLLOWED' })],
  ])('refuses %s, as the schema does', (constraint, rowOf) => {
    const row = rowOf()
    expect(() => { insert('breakout_snapshots', row) }).toThrow(refusedBy(constraint))
    expect(BreakoutSnapshotSchema.safeParse(asSchemaRow(row)).success).toBe(false)
  })

  it('holds one snapshot per card', () => {
    insert('breakout_snapshots', pending())
    expect(() => { insert('breakout_snapshots', pending()) }).toThrow(/UNIQUE constraint failed: breakout_snapshots.card_id/)
  })

  it('holds analysis_symbol to an #analysis, and to a symbol\'s shape', () => {
    expect(() => journal.prepare('UPDATE cards SET analysis_symbol = ? WHERE id = ?').run('XAUUSD', planId)).toThrow(refusedBy('analysis_symbol_only_on_an_analysis'))
    expect(() => journal.prepare('UPDATE cards SET analysis_symbol = ? WHERE id = ?').run('xauusd', analyses.typed)).toThrow(refusedBy('analysis_symbol_is_a_symbol'))
  })
})

describe('a snapshot goes with what it is about', () => {
  beforeEach(() => {
    apply()
    migrateDeliberately(journal) // today's delete code runs on today's schema: every migration after this one too
    insert('breakout_snapshots', computed({ auto_analysis_card_id: analyses.typed }))
  })
  const count = (): unknown => journal.prepare('SELECT COUNT(*) AS n FROM breakout_snapshots').get()

  it('stays with a card in the bin (a mark, rule 5), and goes with one destroyed for good', () => {
    expect(deleteCard(journal, planId, INSTANT)).toBe(0)
    expect(count()).toEqual({ n: 1 })
    expect(deleteCardPermanently(journal, temp.mediaRoot, planId)).toEqual({ images: 0 })
    expect(count()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('loses only its record of the link when the analysis is destroyed — never its figures', () => {
    expect(deleteCard(journal, analyses.typed, INSTANT)).toBe(0)
    expect(deleteCardPermanently(journal, temp.mediaRoot, analyses.typed)).toEqual({ images: 0 })
    expect(journal.prepare('SELECT auto_analysis_card_id, brk_compression_bp FROM breakout_snapshots').get()).toEqual({ auto_analysis_card_id: null, brk_compression_bp: 6200 })
  })

  it('goes with its account', () => {
    expect(deleteAccount(journal, temp.mediaRoot, accountId)).not.toBeNull()
    expect(count()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
