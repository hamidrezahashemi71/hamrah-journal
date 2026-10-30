import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { createAccount } from '../repository/accounts.ts'
import { insertCardBefore0051 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0048 against a journal that already exists** (AI-1A, D-795…), and the two new tables' guarantees at the
 * table: raw SQL, because a restore inserts rows directly.
 *
 * Red-proofs, each against this file alone: `ai_message_role_has_its_facts` removed; `saved_card_id`'s ON DELETE SET NULL
 * made a plain reference; the budget's DEFAULT changed to 5000 — each turned a case below red.
 */
const MIGRATION = '0048_ai1a.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0048-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0047.db'))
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

const THREAD = '00000000-0000-4000-8000-0000000000b1'
const QUESTION = { id: '00000000-0000-4000-8000-0000000000c1', seq: 1, role: 'USER', body: 'سؤال', image_count: 1, gate: 'MORNING', model: null, input_tokens: 0, output_tokens: 0, outcome: null, saved_card_id: null }
const ANSWER = { id: '00000000-0000-4000-8000-0000000000c2', seq: 2, role: 'AI', body: 'پاسخ', image_count: 0, gate: 'MORNING', model: 'claude-sonnet-5-5', input_tokens: 1200, output_tokens: 300, outcome: 'ANSWERED', saved_card_id: null }

function insertThread(db: Db, accountId: string, id = THREAD, day = '2026-10-28'): void {
  db.prepare('INSERT INTO ai_threads (id, account_id, broker_day, created_at) VALUES (?, ?, ?, ?)').run(id, accountId, day, INSTANT)
}
function insertMessage(db: Db, message: Record<string, unknown>): void {
  db.prepare(
    `INSERT INTO ai_messages (id, thread_id, seq, role, body, image_count, gate, model, input_tokens, output_tokens, outcome, saved_card_id, created_at)
     VALUES (@id, @thread_id, @seq, @role, @body, @image_count, @gate, @model, @input_tokens, @output_tokens, @outcome, @saved_card_id, @created_at)`,
  ).run({ thread_id: THREAD, created_at: INSTANT, ...message })
}

describe('0048 on a journal that already exists', () => {
  it('is the one after 0047', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0047_wait1.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0047_wait1.sql')
  })

  it("leaves an account's saved rules standing and gives it the owner's three defaults", () => {
    const account = createAccount(journal, makeAccount())
    journal.prepare("INSERT INTO account_guard_settings (account_id, no_stop_seconds, revenge_minutes, drawdown_max_bp, updated_at) VALUES (?, 90, 20, 250, ?)").run(account.id, INSTANT)
    const before = journal.prepare('SELECT * FROM account_guard_settings').get() as Record<string, unknown>
    apply()
    expect(journal.prepare('SELECT * FROM account_guard_settings').get()).toEqual({ ...before, ai_model: 'claude-sonnet-5-5', ai_daily_budget_tokens: 50000, ai_time_gates: 1 })
  })
})

describe('0048 at the table', () => {
  let accountId: string
  beforeEach(() => {
    apply()
    accountId = createAccount(journal, makeAccount()).id
  })

  it('takes a question and its answer, and one thread per account and day', () => {
    insertThread(journal, accountId)
    insertMessage(journal, QUESTION)
    insertMessage(journal, ANSWER)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM ai_messages').get()).toEqual({ n: 2 })
    expect(() => { insertThread(journal, accountId, '00000000-0000-4000-8000-0000000000b2') }).toThrow(/UNIQUE constraint failed: ai_threads.account_id, ai_threads.broker_day/)
    expect(() => { insertMessage(journal, { ...ANSWER, id: '00000000-0000-4000-8000-0000000000c3' }) }).toThrow(/UNIQUE constraint failed: ai_messages.thread_id, ai_messages.seq/)
  })

  it('refuses a question with tokens, a model or an outcome, and an answer without a model or with images', () => {
    insertThread(journal, accountId)
    expect(() => { insertMessage(journal, { ...QUESTION, input_tokens: 5 }) }).toThrow(refusedBy('ai_message_role_has_its_facts'))
    expect(() => { insertMessage(journal, { ...QUESTION, model: 'claude-sonnet-5-5' }) }).toThrow(refusedBy('ai_message_role_has_its_facts'))
    expect(() => { insertMessage(journal, { ...QUESTION, outcome: 'ANSWERED' }) }).toThrow(refusedBy('ai_message_role_has_its_facts'))
    expect(() => { insertMessage(journal, { ...ANSWER, model: null }) }).toThrow(refusedBy('ai_message_role_has_its_facts'))
    expect(() => { insertMessage(journal, { ...ANSWER, image_count: 1 }) }).toThrow(refusedBy('ai_message_role_has_its_facts'))
  })

  it('refuses an unknown gate, role or outcome, a model not Claude, negative tokens and too many images', () => {
    insertThread(journal, accountId)
    expect(() => { insertMessage(journal, { ...QUESTION, gate: 'NOON' }) }).toThrow(refusedBy('ai_message_gate_is_known'))
    expect(() => { insertMessage(journal, { ...QUESTION, role: 'SYSTEM' }) }).toThrow(refusedBy('ai_message_role_is_known'))
    expect(() => { insertMessage(journal, { ...ANSWER, outcome: 'PARTIAL' }) }).toThrow(refusedBy('ai_message_outcome_is_known'))
    expect(() => { insertMessage(journal, { ...ANSWER, model: 'gpt-5' }) }).toThrow(refusedBy('ai_message_model_is_a_claude'))
    expect(() => { insertMessage(journal, { ...ANSWER, output_tokens: -1 }) }).toThrow(refusedBy('ai_message_output_tokens_counted'))
    expect(() => { insertMessage(journal, { ...QUESTION, image_count: 5 }) }).toThrow(refusedBy('ai_message_image_count_in_range'))
    expect(() => { insertMessage(journal, { ...QUESTION, seq: 0 }) }).toThrow(refusedBy('ai_message_seq_counts_from_one'))
    expect(() => { insertThread(journal, accountId, '00000000-0000-4000-8000-0000000000b3', '28-10-2026') }).toThrow(refusedBy('ai_thread_day_is_a_day'))
  })

  it("refuses settings outside their bounds", () => {
    const write = (column: string, value: unknown) => () => journal.prepare(`INSERT INTO account_guard_settings (account_id, no_stop_seconds, revenge_minutes, drawdown_max_bp, updated_at, ${column}) VALUES (?, 60, 15, 300, ?, ?)`).run(accountId, INSTANT, value)
    expect(write('ai_daily_budget_tokens', 999)).toThrow(refusedBy('ai_daily_budget_in_range'))
    expect(write('ai_time_gates', 2)).toThrow(refusedBy('ai_time_gates_is_a_switch'))
    expect(write('ai_model', 'sonnet')).toThrow(refusedBy('ai_model_is_a_claude'))
  })

  it("goes with its account, and a saved answer outlives its card's permanent delete", () => {
    const card = insertCardBefore0051(journal, makeCardOfKind(accountId, CARD_KINDS.ANALYSIS, { body: 'saved' }))
    insertThread(journal, accountId)
    insertMessage(journal, QUESTION)
    insertMessage(journal, { ...ANSWER, saved_card_id: card.id })
    journal.prepare('DELETE FROM cards WHERE id = ?').run(card.id)
    expect(journal.prepare('SELECT saved_card_id FROM ai_messages WHERE id = ?').get(ANSWER.id)).toEqual({ saved_card_id: null })
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM ai_threads) + (SELECT COUNT(*) FROM ai_messages) AS n').get()).toEqual({ n: 0 })
  })
})
