import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0049 against a journal that already exists** (AI-1C, D-828), and the three flags' guarantees at the
 * table: raw SQL, because a restore inserts rows directly.
 *
 * Red-proofs, each against this file alone: the DEFAULT 0 changed to 1 (an old review read as Claude's); the empty-answer
 * clause removed from `day_review_best_from_draft_is_a_flag` — each turned a case below red.
 */
const MIGRATION = '0049_ai1c.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0049-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0048.db'))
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
let reviews = 0
const insertReview = (accountId: string, over: Record<string, unknown> = {}): void => {
  reviews += 1
  const row = { id: `00000000-0000-4000-8000-${String(reviews).padStart(12, '0')}`, account_id: accountId, day: `2026-10-${String(10 + reviews)}`, best: 'صبر کردم', mistake: '', tomorrow: 'فقط SP2L', discipline: 4, tomorrow_seen_at: null, created_at: INSTANT, updated_at: INSTANT, ...over }
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO day_reviews (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

describe('0049 on a journal that already exists', () => {
  it('is the one after 0048', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0048_ai1a.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0048_ai1a.sql')
  })

  it('leaves every review standing, its words his: all three flags 0', () => {
    const account = createAccount(journal, makeAccount())
    insertReview(account.id)
    const before = journal.prepare('SELECT * FROM day_reviews').get() as Record<string, unknown>
    apply()
    expect(journal.prepare('SELECT * FROM day_reviews').get()).toEqual({ ...before, best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 0 })
  })
})

describe('0049 at the table', () => {
  let accountId: string
  beforeEach(() => {
    apply()
    accountId = createAccount(journal, makeAccount()).id
  })

  it('takes a flag on an answer that says something', () => {
    insertReview(accountId, { best_from_draft: 1, tomorrow_from_draft: 1 })
    expect(journal.prepare('SELECT best_from_draft, mistake_from_draft, tomorrow_from_draft FROM day_reviews').get()).toEqual({ best_from_draft: 1, mistake_from_draft: 0, tomorrow_from_draft: 1 })
  })

  it('refuses a flag that is not 0 or 1, and a flag on an empty answer', () => {
    expect(() => { insertReview(accountId, { best_from_draft: 2 }) }).toThrow(refusedBy('day_review_best_from_draft_is_a_flag'))
    expect(() => { insertReview(accountId, { tomorrow_from_draft: 'yes' }) }).toThrow(refusedBy('day_review_tomorrow_from_draft_is_a_flag'))
    expect(() => { insertReview(accountId, { mistake_from_draft: 1 }) }).toThrow(refusedBy('day_review_mistake_from_draft_is_a_flag'))
    expect(() => { insertReview(accountId, { best: '', best_from_draft: 1 }) }).toThrow(refusedBy('day_review_best_from_draft_is_a_flag'))
  })
})
