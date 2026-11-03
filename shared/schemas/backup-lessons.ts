import { z } from 'zod'

import { LessonImpressionSchema, LessonSchema, type Lesson, type LessonImpression } from './lesson.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **The lesson library and its log, in a backup** (0059, MENTOR-1A, D-916) — spread into `BackupShapeSchema`. Optional,
 * as every list since 0015. The library is the journal's, not an account's (WAIT-1's rule, D-785): a file that holds
 * `lessons` replaces it whole; a file from before 0059 leaves it standing. Deleted rows ride along — they are kept.
 */
export const LESSON_BACKUP_SHAPE = {
  lessons: z.array(LessonSchema).optional(),
  lesson_impressions: z.array(LessonImpressionSchema).optional(),
}

interface Held {
  readonly lessons?: readonly Lesson[] | undefined
  readonly lesson_impressions?: readonly LessonImpression[] | undefined
}

/**
 * **0059's two lists, judged before a restore touches anything**: each lesson once, of no account or of one the file
 * holds, promoted from a card the file holds; each impression once, of a lesson and an account the file holds.
 */
export function lessonIssues(backup: Held, accountIds: ReadonlySet<string>, cardIds: ReadonlySet<string>): Issue[] {
  const issues: Issue[] = []
  const lessons = new Set<string>()
  ;(backup.lessons ?? []).forEach((lesson, index) => {
    if (lessons.has(lesson.id)) issues.push({ path: ['lessons', index, 'id'], message: `lesson ${lesson.id} is in this backup twice — this backup is damaged` })
    lessons.add(lesson.id)
    if (lesson.account_id !== null && !accountIds.has(lesson.account_id)) {
      issues.push({ path: ['lessons', index, 'account_id'], message: `lesson ${lesson.id} belongs to account ${lesson.account_id}, which is not in this backup` })
    }
    if (lesson.from_card_id !== null && !cardIds.has(lesson.from_card_id)) {
      issues.push({ path: ['lessons', index, 'from_card_id'], message: `lesson ${lesson.id} was promoted from card ${lesson.from_card_id}, which is not in this backup` })
    }
  })
  const impressions = new Set<string>()
  ;(backup.lesson_impressions ?? []).forEach((row, index) => {
    if (impressions.has(row.id)) issues.push({ path: ['lesson_impressions', index, 'id'], message: `lesson impression ${row.id} is in this backup twice — this backup is damaged` })
    impressions.add(row.id)
    if (!lessons.has(row.lesson_id)) issues.push({ path: ['lesson_impressions', index, 'lesson_id'], message: `a lesson impression names lesson ${row.lesson_id}, which is not in this backup` })
    if (!accountIds.has(row.account_id)) issues.push({ path: ['lesson_impressions', index, 'account_id'], message: `a lesson impression belongs to account ${row.account_id}, which is not in this backup` })
  })
  return issues
}
