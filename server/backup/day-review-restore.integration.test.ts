import fs from 'node:fs'
import { NO_STAMP_INPUT } from '../../shared/trade-stamps/stamps.ts'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { StoredDayFactsSchema, type DayReview, type DayReviewSnapshot } from '../../shared/schemas/day-review.ts'
import { dayFacts } from '../domain/day-review/facts.ts'
import { createAccount } from '../repository/accounts.ts'
import { addSnapshot, createDayReview, listAllDayReviews, listAllSnapshots, saveAnswers } from '../repository/day-reviews.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup, snapshotRoot } from './restore.ts'
import { newestBackup, readBackupJournal } from './store.ts'
import { withoutV9 } from '../test-support/older-facts.ts'

/**
 * **The daily reviews across a backup and a restore** (0031, DAY-REVIEW-1, D-541). Both tables cascade with the account
 * and neither can be rebuilt — a snapshot is the day as it was computed then — so a backup that left them out would
 * lose every review at the first restore.
 */
let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-10-27T10:00:00+03:30')
const DAY = '2026-10-12'
const FACTS = dayFacts({
  day: DAY, cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
  setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null }, contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: NO_STAMP_INPUT, dayEnd: null,
})

const reviewOf = (accountId: string, over: Partial<DayReview> = {}): DayReview => ({
  id: testId('review'), account_id: accountId, day: DAY, best: 'صبر کردم', mistake: '', tomorrow: 'فقط SP2L', discipline: 4,
  tomorrow_seen_at: null, created_at: INSTANT, updated_at: INSTANT, best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 0, ...over,
})
const snapshotOf = (reviewId: string, over: Partial<DayReviewSnapshot> = {}): DayReviewSnapshot => ({
  id: testId('snapshot'), review_id: reviewId, taken_at: INSTANT, app_commit: null, journal_minor: 10_094_867, mt5_minor: 10_094_867, facts: FACTS, ...over,
})

/** The same day's facts as a v2 snapshot froze them, before the day had its news (WRAP-2). */
const FACTS_V2 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...withoutV9(FACTS), facts_version: 2, news: undefined, mood: undefined, prop: undefined, entry: undefined, ceiling: undefined }, (key, value: unknown) => (key === 'moves' ? undefined : value))))

/** An account with one review that has been snapshotted twice — first under v2, then under the current version. */
function journal() {
  const account = createAccount(temp.db, makeAccount())
  const review = reviewOf(account.id)
  const first = snapshotOf(review.id, { facts: FACTS_V2 })
  const second = snapshotOf(review.id, { taken_at: '2026-10-14T09:00:00+03:30', app_commit: 'a'.repeat(40) })
  createDayReview(temp.db, review, first)
  addSnapshot(temp.db, second)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  const byId = <Row extends { id: string }>(rows: readonly Row[]): Row[] => [...rows].sort((a, b) => a.id.localeCompare(b.id))
  return { account, review, snapshots: byId([first, second]), backUp, restore }
}

describe('the daily reviews across a restore', () => {
  it('are carried by a backup: every review, and every snapshot — the older ones too', () => {
    const { review, snapshots } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(backup.day_reviews).toEqual([review])
    expect(backup.day_review_snapshots).toEqual(snapshots)
  })

  it('come back exactly: what changed after the backup is gone, what was in it is there', () => {
    const { account, review, snapshots, backUp, restore } = journal()
    const { name } = backUp()
    saveAnswers(temp.db, account.id, DAY, { best: 'changed', mistake: 'changed', tomorrow: 'changed', discipline: 1 }, { best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 0 }, INSTANT)
    addSnapshot(temp.db, snapshotOf(review.id, { taken_at: '2026-10-20T09:00:00+03:30' }))
    const later = reviewOf(account.id, { day: '2026-10-13' })
    createDayReview(temp.db, later, snapshotOf(later.id))

    restore(name)

    expect(listAllDayReviews(temp.db)).toEqual([review])
    expect(listAllSnapshots(temp.db)).toEqual(snapshots)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  /**
   * **A backup from before 0031 holds neither list, and a restore replaces the journal as that file was** (owner's
   * ruling, 2026-10-13): the reviews written since go with it — and are not lost, because the pre-restore snapshot,
   * taken before anything moves, holds them.
   */
  it('are replaced by a backup from before 0031 — and kept in the pre-restore snapshot', () => {
    const { review, snapshots, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { day_reviews, day_review_snapshots, ...before0031 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect([day_reviews, day_review_snapshots].map((rows) => (rows as unknown[]).length)).toEqual([1, 2])
    expect(BackupSchema.safeParse(before0031).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0031))

    restore(stored.name)

    expect(listAllDayReviews(temp.db)).toEqual([])
    expect(listAllSnapshots(temp.db)).toEqual([])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])

    const kept = newestBackup(snapshotRoot(temp.backupsRoot))
    expect(kept).not.toBeNull()
    if (kept === null) return
    const held = readBackupJournal(kept)
    expect(held.day_reviews).toEqual([review])
    expect(held.day_review_snapshots).toEqual(snapshots)
  })

  /**
   * **A backup from before 0049 holds no draft flags** (AI-1C, D-828): its reviews come back with all three at 0 — his
   * words, as they were: no draft existed. A flag carried by a backup comes back as it was.
   */
  it('come back from a backup before 0049 with every answer his, and with their flags from one after it', () => {
    const { review, backUp, restore } = journal()
    saveAnswers(temp.db, review.account_id, DAY, { best: review.best, mistake: '', tomorrow: review.tomorrow, discipline: 4 }, { best_from_draft: 1, mistake_from_draft: 0, tomorrow_from_draft: 0 }, INSTANT)
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { day_reviews: Record<string, unknown>[] }
    expect(backup.day_reviews[0]).toMatchObject({ best_from_draft: 1 })

    restore(stored.name)
    expect(listAllDayReviews(temp.db)[0]).toMatchObject({ best_from_draft: 1, mistake_from_draft: 0, tomorrow_from_draft: 0 })

    const before0049 = { ...backup, day_reviews: backup.day_reviews.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !key.endsWith('_from_draft')))) }
    fs.writeFileSync(file, JSON.stringify(before0049))
    restore(stored.name)
    expect(listAllDayReviews(temp.db)[0]).toMatchObject({ best: review.best, best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 0 })
  })

  it.each<[string, (backup: ReturnType<typeof exportJournal>) => unknown]>([
    ['a review twice', (backup) => ({ ...backup, day_reviews: [...(backup.day_reviews ?? []), ...(backup.day_reviews ?? [])] })],
    ['two reviews of one day on one account', (backup) => ({ ...backup, day_reviews: [...(backup.day_reviews ?? []), { ...backup.day_reviews?.[0], id: testId('twin') }] })],
    ['a review of an account the file does not hold', (backup) => ({ ...backup, day_reviews: backup.day_reviews?.map((review) => ({ ...review, account_id: testId('ghost') })) })],
    ['a snapshot twice', (backup) => ({ ...backup, day_review_snapshots: [...(backup.day_review_snapshots ?? []), backup.day_review_snapshots?.[0]] })],
    ['a snapshot of a review the file does not hold', (backup) => ({ ...backup, day_reviews: [] })],
    ['a snapshot of an unreconciled journal', (backup) => ({ ...backup, day_review_snapshots: backup.day_review_snapshots?.map((snapshot) => ({ ...snapshot, mt5_minor: snapshot.mt5_minor + 1 })) })],
  ])('refuse a backup holding %s, before anything is touched', (_name, damaged) => {
    journal()
    expect(BackupSchema.safeParse(damaged(exportJournal(temp.db, NOW))).success).toBe(false)
  })
})
