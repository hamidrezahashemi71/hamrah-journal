import { describe, expect, it } from 'vitest'

import { gradeBy, gradeByRule } from './grade.ts'

/** The rule (PLAN-3 item 1, D-837): with = A, range = B, against or near the news = C, no context = no grade. */
describe('gradeByRule', () => {
  it.each([
    ['WITH', 'none', { rule: 'A', reason: 'WITH' }],
    ['RANGE', 'none', { rule: 'B', reason: 'RANGE' }],
    ['AGAINST', 'none', { rule: 'C', reason: 'AGAINST' }],
    ['UNSET', 'none', { rule: null, reason: 'UNSET' }],
    ['WITH', 'event', { rule: 'C', reason: 'NEWS' }],
    ['RANGE', 'event', { rule: 'C', reason: 'NEWS' }],
    ['UNSET', 'event', { rule: 'C', reason: 'NEWS' }],
    ['AGAINST', 'event', { rule: 'C', reason: 'AGAINST_NEWS' }],
    // An unreadable calendar is not a release: the context's grade, said «نامعلوم» beside it.
    ['WITH', 'unknown', { rule: 'A', reason: 'WITH' }],
    ['UNSET', 'unknown', { rule: null, reason: 'UNSET' }],
  ] as const)('%s, news %s → %o', (alignment, news, grade) => {
    expect(gradeByRule(alignment, news)).toEqual(grade)
  })
})

describe('gradeBy — compared, never flagged', () => {
  it('is the rule’s while it is the rule’s answer, his once it differs, nobody’s when there is none', () => {
    const range = gradeByRule('RANGE', 'none')
    expect(gradeBy('B', range)).toBe('RULE')
    expect(gradeBy('A', range)).toBe('OWNER')
    expect(gradeBy(null, range)).toBeNull()
    expect(gradeBy('B', gradeByRule('UNSET', 'none'))).toBe('OWNER')
  })
})
