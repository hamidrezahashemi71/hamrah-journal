import type { Alignment } from '../day-context/alignment.ts'
import type { Grade, RuleGrade } from '../schemas/grade.ts'

/**
 * **A plan's grade by rule** (PLAN-3 item 1, D-837): the context it is taken in, and the news. Pure.
 *
 *   a high-impact release within ±30 min   → C   (NEWS, or AGAINST_NEWS when the context is against it too)
 *   with the day's context                  → A
 *   a range day                             → B
 *   against the day's context               → C
 *   no context called                       → no grade (the size weighs 1.00, and the strip says the context is unset)
 *
 * An unknown calendar is not a release: the grade is the context's, and the breakdown says «نامعلوم» beside it, as
 * CTX-1 already rules for the news weight. Claude may propose a grade; it never becomes one without his press.
 */
export function gradeByRule(alignment: Alignment, news: 'none' | 'event' | 'unknown'): RuleGrade {
  if (news === 'event') return { rule: 'C', reason: alignment === 'AGAINST' ? 'AGAINST_NEWS' : 'NEWS' }
  switch (alignment) {
    case 'WITH': return { rule: 'A', reason: 'WITH' }
    case 'RANGE': return { rule: 'B', reason: 'RANGE' }
    case 'AGAINST': return { rule: 'C', reason: 'AGAINST' }
    case 'UNSET': return { rule: null, reason: 'UNSET' }
  }
}

/** Whose a grade is: the rule's while it is the rule's answer, his once it differs — compared, never flagged. */
export function gradeBy(grade: Grade | null, rule: RuleGrade): 'RULE' | 'OWNER' | null {
  if (grade === null) return null
  return grade === rule.rule ? 'RULE' : 'OWNER'
}
