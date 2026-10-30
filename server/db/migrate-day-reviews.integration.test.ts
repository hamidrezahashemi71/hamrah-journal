import fs from 'node:fs'
import { NO_STAMP_INPUT } from '../../shared/trade-stamps/stamps.ts'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { dayFacts } from '../domain/day-review/facts.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { countDayReviews, createDayReview, getDayReview, listAllSnapshots, listSnapshots } from '../repository/day-reviews.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { insertCardBefore0036 } from '../test-support/cards-before-0026.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0031 against a journal that already has accounts and cards in it** (DAY-REVIEW-1, D-541), and the two
 * tables' own guarantees held at the table: raw SQL for every CHECK, because the constraint is the guarantee and the
 * Zod schema only the first message (D-087) — a restore inserts rows directly. Every constraint is named, so
 * `refusedBy` says which one fired.
 */
const MIGRATION = '0031_day_reviews.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const DAY = '2026-10-12'

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0031-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0030.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)

const EMPTY_FACTS = dayFacts({
  day: DAY, cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
  setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null }, contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: NO_STAMP_INPUT, dayEnd: null,
})

const reviewRow = (accountId: string, over: Record<string, unknown> = {}) => ({
  id: testId('review'), account_id: accountId, day: DAY, best: 'صبر کردم', mistake: '', tomorrow: 'فقط SP2L', discipline: 4,
  tomorrow_seen_at: null, created_at: INSTANT, updated_at: INSTANT, ...over,
})
const snapshotRow = (reviewId: string, over: Record<string, unknown> = {}) => ({
  id: testId('snapshot'), review_id: reviewId, taken_at: INSTANT, app_commit: 'a'.repeat(40), journal_minor: 10_094_867, mt5_minor: 10_094_867,
  facts: JSON.stringify(EMPTY_FACTS), ...over,
})
const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

describe('0031 on a journal that already exists', () => {
  // It was the last until 0032 (5L-D); `migrate-price-alerts` now holds which is last.
  it('is the one after 0030, and the one before 0032', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0030_plan_scenarios.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0032_price_alerts_news_telegram.sql')
  })

  /** 0031 alters no table: every account and every card must read back byte for byte, and both new tables start empty. */
  it('keeps every account and every card exactly as they were, and starts both new tables empty', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    // A card that names no symbol: this scratch journal has no definitions (a test journal's come from a trigger of its own).
    insertCardBefore0036(journal, makeCard(account.id))
    const everything = (): unknown[] => [listAccounts(journal), journal.prepare('SELECT * FROM cards ORDER BY id').all()]
    const before = everything()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(everything()).toEqual(before)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM day_reviews').get()).toEqual({ n: 0 })
    expect(journal.prepare('SELECT COUNT(*) AS n FROM day_review_snapshots').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('day_reviews, at the table', () => {
  const raw = (over: Record<string, unknown>): void => {
    insert(temp.db, 'day_reviews', reviewRow(createAccount(temp.db, makeAccount()).id, over))
  }

  it('takes a review as his form writes one — an answer he did not give is an empty text, a rating he did not give is NULL', () => {
    expect(() => { raw({ best: '', mistake: '', tomorrow: '', discipline: null }) }).not.toThrow()
  })

  it.each([
    ['day_review_id_is_an_id', { id: 'short' }],
    ['day_review_day_is_a_day', { day: '12 Oct' }],
    ['day_review_best_is_one_short_line', { best: 'x'.repeat(121) }],
    ['day_review_best_is_one_short_line', { best: ' padded' }],
    ['day_review_mistake_is_one_short_line', { mistake: 'two\nlines' }],
    ['day_review_tomorrow_is_one_short_line', { tomorrow: 'x'.repeat(121) }],
    ['day_review_discipline_is_1_to_5', { discipline: 0 }],
    ['day_review_discipline_is_1_to_5', { discipline: 6 }],
    ['day_review_discipline_is_1_to_5', { discipline: 2.5 }],
    ['day_review_seen_at_is_an_instant', { tomorrow_seen_at: '2026-10-13T09:00:00' }],
    ['day_review_created_at_is_an_instant', { created_at: 'yesterday' }],
    ['day_review_updated_at_is_an_instant', { updated_at: '2026-10-13' }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { raw(values) }).toThrow(refusedBy(constraint))
  })

  it('holds 120 characters of Farsi — counted as characters, not bytes', () => {
    expect(() => { raw({ best: 'ص'.repeat(120) }) }).not.toThrow()
  })

  it('holds one review per account per day, and the same day on another account', () => {
    const mine = createAccount(temp.db, makeAccount())
    const other = createAccount(temp.db, makeAccount())
    insert(temp.db, 'day_reviews', reviewRow(mine.id))
    expect(() => { insert(temp.db, 'day_reviews', reviewRow(mine.id)) }).toThrow(/UNIQUE constraint failed: day_reviews.account_id, day_reviews.day/)
    expect(() => { insert(temp.db, 'day_reviews', reviewRow(other.id)) }).not.toThrow()
  })

  it('refuses a review for an account that does not exist', () => {
    expect(() => { insert(temp.db, 'day_reviews', reviewRow(testId('ghost'))) }).toThrow(/FOREIGN KEY/)
  })
})

describe('day_review_snapshots, at the table', () => {
  const raw = (over: Record<string, unknown>): void => {
    const review = reviewRow(createAccount(temp.db, makeAccount()).id)
    insert(temp.db, 'day_reviews', review)
    insert(temp.db, 'day_review_snapshots', snapshotRow(review.id, over))
  }

  it('takes a snapshot with no known commit', () => {
    expect(() => { raw({ app_commit: null }) }).not.toThrow()
  })

  it.each([
    ['day_review_snapshot_id_is_an_id', { id: 'short' }],
    ['day_review_snapshot_taken_at_is_an_instant', { taken_at: '2026-10-13T09:00:00' }],
    ['day_review_snapshot_commit_is_a_commit', { app_commit: 'ffe4473' }],
    ['day_review_snapshot_commit_is_a_commit', { app_commit: 'G'.repeat(40) }],
    ['day_review_snapshot_journal_is_an_integer', { journal_minor: 100.5, mt5_minor: 100.5 }],
    // A cent apart is not reconciled, and a snapshot of an unreconciled journal cannot be stored at all.
    ['day_review_snapshot_is_of_a_reconciled_journal', { mt5_minor: 10_094_868 }],
    ['day_review_snapshot_facts_are_an_object', { facts: '[1]' }],
    ['day_review_snapshot_facts_are_an_object', { facts: 'not json' }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { raw(values) }).toThrow(refusedBy(constraint))
  })

  it('refuses a snapshot of a review that does not exist', () => {
    expect(() => { insert(temp.db, 'day_review_snapshots', snapshotRow(testId('ghost'))) }).toThrow(/FOREIGN KEY/)
  })
})

describe('a review and its snapshots', () => {
  const stored = (accountId: string) => {
    const review = { ...reviewRow(accountId), discipline: 4 as const, best_from_draft: 0 as const, mistake_from_draft: 0 as const, tomorrow_from_draft: 0 as const }
    createDayReview(temp.db, review, { ...snapshotRow(review.id), facts: EMPTY_FACTS })
    return review
  }

  it('read back through the repository as they were written, the facts as an object again', () => {
    const account = createAccount(temp.db, makeAccount())
    const review = stored(account.id)
    expect(getDayReview(temp.db, account.id, DAY)).toEqual(review)
    expect(listSnapshots(temp.db, review.id).map((snapshot) => snapshot.facts)).toEqual([EMPTY_FACTS])
  })

  it('go with their account — the snapshots through the review — and leave another account’s alone', () => {
    const mine = createAccount(temp.db, makeAccount())
    const other = createAccount(temp.db, makeAccount())
    stored(mine.id)
    const kept = stored(other.id)

    expect(deleteAccount(temp.db, temp.mediaRoot, mine.id)).toMatchObject({ reviews: 1 })
    expect(countDayReviews(temp.db, mine.id)).toBe(0)
    expect(countDayReviews(temp.db, other.id)).toBe(1)
    expect(listAllSnapshots(temp.db).map((snapshot) => snapshot.review_id)).toEqual([kept.id])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })
})
