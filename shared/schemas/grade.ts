import { z } from 'zod'

/**
 * **A #plan's grade, A | B | C** (PLAN-3 item 1, migration 0051, D-837) — Jeff's "allocation". Set by rule from the
 * context the plan is taken in and the news, changed by his hand; the size's weight reads it (one source).
 */
export const GRADES = ['A', 'B', 'C'] as const
export const GradeSchema = z.enum(GRADES)
export type Grade = z.infer<typeof GradeSchema>

/**
 * Why the rule gave its grade: the alignment with the day's context, or a high-impact release within ±30 minutes
 * (alone, or with the context against it). UNSET: no context called — no grade by rule (weight 1.00, said).
 *
 * And, on a plan made from a prep level on a day of his trend call (UX-8 A4, D-979), where the level stands against the
 * 09:30 close: the first tradable level ahead (A), a later one or one behind the close (B), or one whose measured move is
 * under 1R≈ away (C). Appended, never renamed: every stored `plan_sources` names one.
 */
export const GRADE_REASONS = ['WITH', 'RANGE', 'AGAINST', 'NEWS', 'AGAINST_NEWS', 'UNSET', 'AHEAD_NEAREST', 'AHEAD_FURTHER', 'BEHIND', 'NO_ROOM'] as const
export const GradeReasonSchema = z.enum(GRADE_REASONS)
export type GradeReason = z.infer<typeof GradeReasonSchema>

/** Claude's proposed grade comes with one sentence, at most this long (PLAN-3, D-837). */
export const GRADE_WHY_MAX = 200

/** The rule's answer — kept beside his choice, so a grade he changed can be told from one the rule gave. */
export const RuleGradeSchema = z.strictObject({ rule: GradeSchema.nullable(), reason: GradeReasonSchema })
export type RuleGrade = z.infer<typeof RuleGradeSchema>
