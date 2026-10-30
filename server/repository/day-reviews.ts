import {
  DayReviewAnswersSchema, DayReviewSchema, DayReviewSnapshotSchema,
  type DayReview, type DayReviewAnswers, type DayReviewSnapshot,
} from '../../shared/schemas/day-review.ts'
import type { Db } from '../db/connection.ts'
import { WriteRefused } from './refusals.ts'

/**
 * **The stored daily review and its frozen snapshots** (migration 0031, DAY-REVIEW-1, D-541).
 *
 * - **A review exists only once he has saved it.** A draft has no row, so nothing here can be written silently, and
 *   nothing that counts reviews can count a draft.
 * - **A snapshot is never updated and never deleted on its own.** Taking it again adds a row; the older ones are kept,
 *   and the review's current snapshot is its newest (`taken_at`, then the order they were written in).
 * - **Ids and instants arrive as arguments** — the http edge makes them — and every row passes its schema both ways.
 *
 * The account's delete takes its reviews by cascade, and their snapshots with them.
 */
export class DayReviewRefused extends WriteRefused {
  override name = 'DayReviewRefused'
}

const REVIEW_COLUMNS = 'id, account_id, day, best, mistake, tomorrow, discipline, tomorrow_seen_at, created_at, updated_at, best_from_draft, mistake_from_draft, tomorrow_from_draft'
const SNAPSHOT_COLUMNS = 'id, review_id, taken_at, app_commit, journal_minor, mt5_minor, facts'

function reviewOf(row: unknown): DayReview {
  return DayReviewSchema.parse(row)
}

/** The facts are stored as JSON text; everything else is the row's own. */
function snapshotOf(row: unknown): DayReviewSnapshot {
  const { facts, ...rest } = row as { facts: string } & Record<string, unknown>
  return DayReviewSnapshotSchema.parse({ ...rest, facts: JSON.parse(facts) as unknown })
}

export function getDayReview(db: Db, accountId: string, day: string): DayReview | null {
  const row: unknown = db.prepare(`SELECT ${REVIEW_COLUMNS} FROM day_reviews WHERE account_id = ? AND day = ?`).get(accountId, day)
  return row === undefined ? null : reviewOf(row)
}

/**
 * Every snapshot of a review, oldest first — the last one is the review's current snapshot. Two taken in one second
 * (an instant is written to the second) keep the order they were written in: `rowid`, never the random id.
 */
export function listSnapshots(db: Db, reviewId: string): DayReviewSnapshot[] {
  const rows: unknown[] = db.prepare(`SELECT ${SNAPSHOT_COLUMNS} FROM day_review_snapshots WHERE review_id = ? ORDER BY unixepoch(taken_at, 'subsec'), rowid`).all(reviewId)
  return rows.map(snapshotOf)
}

function insertReview(db: Db, review: DayReview): void {
  db.prepare(
    `INSERT INTO day_reviews (${REVIEW_COLUMNS})
     VALUES (@id, @account_id, @day, @best, @mistake, @tomorrow, @discipline, @tomorrow_seen_at, @created_at, @updated_at, @best_from_draft, @mistake_from_draft, @tomorrow_from_draft)`,
  ).run(DayReviewSchema.parse(review))
}

function insertSnapshot(db: Db, snapshot: DayReviewSnapshot): void {
  const row = DayReviewSnapshotSchema.parse(snapshot)
  db.prepare(
    `INSERT INTO day_review_snapshots (${SNAPSHOT_COLUMNS})
     VALUES (@id, @review_id, @taken_at, @app_commit, @journal_minor, @mt5_minor, @facts)`,
  ).run({ ...row, facts: JSON.stringify(row.facts) })
}

/**
 * **He saves the day's review: the row and its first snapshot, together or not at all.** A day already reviewed is
 * refused — its answers are changed by `saveAnswers`, and its facts by `addSnapshot`; a second review of one day is
 * what the table's UNIQUE forbids, said here first and in words.
 */
export function createDayReview(db: Db, review: DayReview, snapshot: DayReviewSnapshot): DayReview {
  return db.transaction((): DayReview => {
    if (getDayReview(db, review.account_id, review.day) !== null) throw new DayReviewRefused(`${review.day} already has a review`)
    insertReview(db, review)
    insertSnapshot(db, snapshot)
    return review
  })()
}

/**
 * His three answers and his rating, changed after the save, with which of them are the evening draft's (0049, D-828 —
 * the caller's `draftFlags`, written as given). The snapshots are not touched: they are not his to edit.
 */
export function saveAnswers(db: Db, accountId: string, day: string, answers: DayReviewAnswers, flags: Pick<DayReview, 'best_from_draft' | 'mistake_from_draft' | 'tomorrow_from_draft'>, updatedAt: string): DayReview | null {
  const next = DayReviewAnswersSchema.parse(answers)
  const { best_from_draft, mistake_from_draft, tomorrow_from_draft } = DayReviewSchema.pick({ best_from_draft: true, mistake_from_draft: true, tomorrow_from_draft: true }).parse(flags)
  const info = db
    .prepare(
      `UPDATE day_reviews SET best = @best, mistake = @mistake, tomorrow = @tomorrow, discipline = @discipline, updated_at = @updatedAt,
              best_from_draft = @best_from_draft, mistake_from_draft = @mistake_from_draft, tomorrow_from_draft = @tomorrow_from_draft
        WHERE account_id = @accountId AND day = @day`,
    )
    .run({ ...next, best_from_draft, mistake_from_draft, tomorrow_from_draft, updatedAt, accountId, day })
  return info.changes === 0 ? null : getDayReview(db, accountId, day)
}

/** The facts taken again, beside the ones already there. */
export function addSnapshot(db: Db, snapshot: DayReviewSnapshot): DayReviewSnapshot {
  insertSnapshot(db, snapshot)
  return snapshot
}

/**
 * **«یک کار برای فردا», for the day he has just opened**: the newest review of an earlier day whose line he has not
 * yet closed — and only if it says something. Shown once: `markTomorrowSeen` is the once.
 */
export function carryOverFor(db: Db, accountId: string, day: string): DayReview | null {
  const review = previousDayReview(db, accountId, day)
  return review !== null && review.tomorrow_seen_at === null && review.tomorrow !== '' ? review : null
}

/** Stamped once: a line already seen keeps the instant it was first closed at. */
export function markTomorrowSeen(db: Db, reviewId: string, seenAt: string): boolean {
  return db.prepare('UPDATE day_reviews SET tomorrow_seen_at = ? WHERE id = ? AND tomorrow_seen_at IS NULL').run(seenAt, reviewId).changes === 1
}

/** The review before this day's — what «یک کار برای فردا» said, to read beside the next review ("did I do it?"). */
export function previousDayReview(db: Db, accountId: string, day: string): DayReview | null {
  const row: unknown = db.prepare(`SELECT ${REVIEW_COLUMNS} FROM day_reviews WHERE account_id = ? AND day < ? ORDER BY day DESC LIMIT 1`).get(accountId, day)
  return row === undefined ? null : reviewOf(row)
}

export function countDayReviews(db: Db, accountId: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM day_reviews WHERE account_id = ?').get(accountId) as { n: number }).n
}

/** Every review as a backup holds it — ordered by id, so two backups of one journal are byte-equal. */
export function listAllDayReviews(db: Db): DayReview[] {
  const rows: unknown[] = db.prepare(`SELECT ${REVIEW_COLUMNS} FROM day_reviews ORDER BY id`).all()
  return rows.map(reviewOf)
}

export function listAllSnapshots(db: Db): DayReviewSnapshot[] {
  // In the order they were written, not by id: a restore inserts them in this order, so two snapshots of one second
  // keep which of them is the newer (`listSnapshots`). Still one order for one journal, so two backups are byte-equal.
  const rows: unknown[] = db.prepare(`SELECT ${SNAPSHOT_COLUMNS} FROM day_review_snapshots ORDER BY rowid`).all()
  return rows.map(snapshotOf)
}

/** A row as it was, by a restore. Through the schema first. */
export function putBackDayReview(db: Db, review: DayReview): void {
  insertReview(db, review)
}

export function putBackSnapshot(db: Db, snapshot: DayReviewSnapshot): void {
  insertSnapshot(db, snapshot)
}
