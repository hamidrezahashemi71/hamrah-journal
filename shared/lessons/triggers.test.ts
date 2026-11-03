import { describe, expect, it } from 'vitest'

import { CARD_KIND_IDS } from '../card-kinds/types.ts'
import { offersLesson } from '../card-kinds/lesson.ts'
import { MENTOR_SEED, mentorsOf } from './mentors.ts'
import { isLessonTrigger, LESSON_SLOTS, LESSON_TRIGGER_CODES, LESSON_TRIGGERS, LessonTriggerSchema, TRIGGER_LABELS } from './triggers.ts'

/**
 * **The trigger registry, the mentor list and the kinds a lesson is promoted from** (MENTOR-1A, D-917, D-918). The spec
 * table merged with its amendment by the owner's ruling: its eleven codes in its priority order, each once, each with a
 * slot and both names — and nothing that chooses a lesson (MENTOR-1B's).
 */
describe('the trigger registry', () => {
  it('holds the merged spec table’s eleven codes, in its order, each once', () => {
    expect(LESSON_TRIGGER_CODES).toEqual([
      'MOOD_END_OF_DAY', 'SECOND_LOSS_TODAY', 'AFTER_LOSS', 'PLANNED_WIN', 'NEAR_DAILY_CAP', 'TRADE_COUNT_REACHED',
      'NO_PLAN_TRADE', 'NEWS_WINDOW', 'PRE_SESSION', 'GREEN_DAY_CLOSE', 'WEEKLY_REVIEW',
    ])
    expect(new Set(LESSON_TRIGGER_CODES).size).toBe(LESSON_TRIGGER_CODES.length)
  })

  it('gives each code the slot it is shown in — the table’s, but the four MENTOR-1B shows compact at the day’s top', () => {
    expect(Object.fromEntries(LESSON_TRIGGERS.map((trigger) => [trigger.code, trigger.slot]))).toEqual({
      MOOD_END_OF_DAY: 'TODAY_COMPACT', SECOND_LOSS_TODAY: 'RESULT_MOOD', AFTER_LOSS: 'RESULT_MOOD', PLANNED_WIN: 'RESULT_MOOD',
      NEAR_DAILY_CAP: 'TODAY_COMPACT', TRADE_COUNT_REACHED: 'TODAY_COMPACT', NO_PLAN_TRADE: 'TODAY_COMPACT', NEWS_WINDOW: 'TODAY_COMPACT',
      PRE_SESSION: 'TODAY_TOP', GREEN_DAY_CLOSE: 'DAY_REVIEW', WEEKLY_REVIEW: 'WEEKLY_REVIEW',
    })
    for (const trigger of LESSON_TRIGGERS) expect(LESSON_SLOTS).toContain(trigger.slot)
  })

  it('names every code in both languages, and no code it does not hold', () => {
    expect(Object.keys(TRIGGER_LABELS)).toEqual([...LESSON_TRIGGER_CODES])
    for (const label of Object.values(TRIGGER_LABELS)) {
      expect(label.fa.trim()).not.toBe('')
      expect(label.en.trim()).not.toBe('')
      expect(label.fa).not.toBe(label.en)
    }
  })

  it('fits the table’s shape CHECK — capitals and underscores, at most 40 (0059)', () => {
    for (const code of [...LESSON_TRIGGER_CODES, ...LESSON_SLOTS]) expect(code).toMatch(/^[A-Z_]{1,40}$/)
  })

  it('knows its own codes and nothing else', () => {
    expect(isLessonTrigger('AFTER_LOSS')).toBe(true)
    expect(isLessonTrigger('after_loss')).toBe(false)
    expect(isLessonTrigger('RANDOM')).toBe(false)
    expect(LessonTriggerSchema.safeParse('RANDOM').success).toBe(false)
  })
})

describe('the mentors the form offers', () => {
  it('starts with the spec’s seed list, then each mentor in use once, in the order first named', () => {
    expect(MENTOR_SEED).toEqual(['Brooks', 'Poursamadi', 'Hougaard', 'Steenbarger', 'Claude', 'خودم'])
    expect(mentorsOf([{ mentor: 'Toma' }, { mentor: 'Brooks' }, { mentor: 'Jeff Holden (SMB)' }, { mentor: 'Toma' }])).toEqual([
      'Brooks', 'Poursamadi', 'Hougaard', 'Steenbarger', 'Claude', 'خودم', 'Toma', 'Jeff Holden (SMB)',
    ])
  })
})

describe('the kinds a lesson is promoted from — the registry’s `lesson` field', () => {
  it('offers «تبدیل به درس» on a #note, an #analysis and a #result only (the brief; a #trade is deferred)', () => {
    expect(CARD_KIND_IDS.filter(offersLesson)).toEqual(['ANALYSIS', 'RESULT', 'NOTE'])
  })
})
