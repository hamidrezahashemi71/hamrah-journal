import { DRAFT_FIELDS, type EveningDraft } from '../../../shared/ai/evening.ts'
import type { DayReview, DayReviewAnswers } from '../../../shared/schemas/day-review.ts'

export type DraftFlags = Pick<DayReview, 'best_from_draft' | 'mistake_from_draft' | 'tomorrow_from_draft'>

/**
 * **Which of his answers came from Claude's evening drafts, unedited** (AI-1C, migration 0049, D-828). Pure.
 *
 * An answer is Claude's exactly when it is not empty and equals, character for character, the line **any** draft kept
 * that day wrote for it — not only the newest: «پیش‌نویس مرور» asked again must not turn a line he saved from the first
 * draft into his own words (`data-integrity-reviewer`, AI-1C M2). Computed by the server on every save from the drafts
 * it keeps — the page sends only the answers — so a line he typed is never counted as Claude's, nor the reverse. No
 * draft: every answer is his.
 */
export function draftFlags(answers: Pick<DayReviewAnswers, 'best' | 'mistake' | 'tomorrow'>, drafts: readonly Pick<EveningDraft, 'best' | 'mistake' | 'tomorrow'>[]): DraftFlags {
  const flag = (field: (typeof DRAFT_FIELDS)[number]): 0 | 1 => (answers[field] !== '' && drafts.some((draft) => answers[field] === draft[field]) ? 1 : 0)
  return { best_from_draft: flag('best'), mistake_from_draft: flag('mistake'), tomorrow_from_draft: flag('tomorrow') }
}
