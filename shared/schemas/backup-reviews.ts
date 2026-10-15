import type { DayContext } from './day-context.ts'
import type { DayReview, DayReviewSnapshot } from './day-review.ts'
import type { LevelMove } from './level-move.ts'

type Issue = { message: string; path: (string | number)[] }

/**
 * **The daily reviews a backup holds, checked before a restore touches anything** (0031, DAY-REVIEW-1, D-541) — the
 * rules the two tables would enforce themselves, said here first and as sentences, for `BackupSchema`'s reason: the
 * image files are copied before the transaction opens, so a row SQLite refuses there is a half-done restore.
 *
 * - a review's id once, and one review per account per day (`day_review_is_one_per_account_and_day`);
 * - a review belongs to an account the file holds;
 * - a snapshot's id once, and it belongs to a review the file holds.
 *
 * That each snapshot is of a reconciled journal, and that its facts have their shape, is `DayReviewSnapshotSchema`'s.
 */
export function reviewIssues(reviews: readonly DayReview[], snapshots: readonly DayReviewSnapshot[], accountIds: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  const days = new Set<string>()

  reviews.forEach((review, index) => {
    if (ids.has(review.id)) issues.push({ path: ['day_reviews', index, 'id'], message: `day_reviews contains ${review.id} twice — this backup is damaged` })
    ids.add(review.id)

    const key = `${review.account_id}/${review.day}`
    if (days.has(key)) issues.push({ path: ['day_reviews', index, 'day'], message: `${review.day} has two reviews on one account — this backup is damaged` })
    days.add(key)

    if (!accountIds.has(review.account_id)) {
      issues.push({ path: ['day_reviews', index, 'account_id'], message: `the review of ${review.day} belongs to account ${review.account_id}, which is not in this backup` })
    }
  })

  const snapshotIds = new Set<string>()
  snapshots.forEach((snapshot, index) => {
    if (snapshotIds.has(snapshot.id)) issues.push({ path: ['day_review_snapshots', index, 'id'], message: `day_review_snapshots contains ${snapshot.id} twice — this backup is damaged` })
    snapshotIds.add(snapshot.id)

    if (!ids.has(snapshot.review_id)) {
      issues.push({ path: ['day_review_snapshots', index, 'review_id'], message: `snapshot ${snapshot.id} belongs to review ${snapshot.review_id}, which is not in this backup` })
    }
  })

  return issues
}

/**
 * **His day-context calls, checked the same way** (0033, CTX-1): an id once (the table's primary key), and each call of
 * an account the file holds. Several calls of one day are the table's design — a change is a second row — not damage.
 */
export function contextIssues(contexts: readonly DayContext[], accountIds: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  contexts.forEach((call, index) => {
    if (ids.has(call.id)) issues.push({ path: ['day_contexts', index, 'id'], message: `day_contexts contains ${call.id} twice — this backup is damaged` })
    ids.add(call.id)
    if (!accountIds.has(call.account_id)) {
      issues.push({ path: ['day_contexts', index, 'account_id'], message: `the context of ${call.day} belongs to account ${call.account_id}, which is not in this backup` })
    }
  })
  return issues
}

/**
 * **The stop and target moves, checked the same way** (0034, STOP-HIST-1): an id once (the primary key), one row per
 * position, stamp, level (SL or TP) and price (`uq_level_move`, a removal's NULL level counting as one value), and each of an
 * account the file holds.
 */
export function levelMoveIssues(moves: readonly LevelMove[], accountIds: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  const keys = new Set<string>()
  moves.forEach((move, index) => {
    if (ids.has(move.id)) issues.push({ path: ['position_level_moves', index, 'id'], message: `position_level_moves contains ${move.id} twice — this backup is damaged` })
    ids.add(move.id)
    const key = [move.account_id, move.position_ticket, move.broker_time, move.level, String(move.to_scaled)].join('/')
    if (keys.has(key)) issues.push({ path: ['position_level_moves', index], message: `the ${move.level} move of ${move.position_ticket} at ${move.broker_time} is in this backup twice — it is damaged` })
    keys.add(key)
    if (!accountIds.has(move.account_id)) {
      issues.push({ path: ['position_level_moves', index, 'account_id'], message: `the move of ${move.position_ticket} belongs to account ${move.account_id}, which is not in this backup` })
    }
  })
  return issues
}
