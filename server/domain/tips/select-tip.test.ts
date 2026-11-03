import { describe, expect, it } from 'vitest'

import { selectTip } from './select-tip.ts'
import { ACCOUNT, at, DAY, LONG_AGO, lesson, lessonId, OTHER_ACCOUNT, shown, state, T10_SOURCE, T2_SOURCE } from '../../test-support/tips.ts'

/**
 * **`selectTip`, spec §8's engine part** (MENTOR-1B) — with the owner's override (2026-11-02) and his rulings of
 * 2026-11-03: R2 (T2 first, nothing until it is active), R5 (the two stop moments pass the cap), R6 (T10 first while a
 * position is open, a day's gap), R7 (the rotation leaves the last tip to a moment). Each test names the rule it holds.
 */
const NOW = at('15:20')
const picked = (choice: ReturnType<typeof selectTip>): string | null => choice?.lesson.id ?? null

describe('T2 is the first tip the journal ever shows (R2)', () => {
  const t2 = lesson(2, { source_ref: T2_SOURCE })
  const tagged = lesson(5, { triggers: ['AFTER_LOSS'] })

  it('shows T2, whatever moment fired, while nothing was ever shown', () => {
    expect(picked(selectTip(state('AFTER_LOSS'), [tagged, t2], [], NOW))).toBe(lessonId(2))
    expect(selectTip(state('AFTER_LOSS'), [tagged, t2], [], NOW)?.slot).toBe('RESULT_MOOD')
  })

  it('shows nothing at all while T2 is not active — a draft, archived, or rewritten out of its source', () => {
    expect(selectTip(state('AFTER_LOSS'), [tagged, { ...t2, status: 'DRAFT' }], [], NOW)).toBeNull()
    expect(selectTip(state('ROTATION'), [tagged, { ...t2, status: 'ARCHIVED' }], [], NOW)).toBeNull()
    expect(selectTip(state('ROTATION'), [tagged, { ...t2, source_ref: 'my own words' }], [], NOW)).toBeNull()
  })

  it('chooses as usual once any tip was shown, on any account', () => {
    expect(picked(selectTip(state('AFTER_LOSS'), [tagged, t2], [LONG_AGO()], NOW))).toBe(lessonId(5))
  })

  it('counts only what was shown before the instant asked about', () => {
    const later = shown(5, DAY, '18:00')
    expect(picked(selectTip(state('AFTER_LOSS'), [tagged, t2], [later], NOW))).toBe(lessonId(2))
  })
})

describe('a position open (the owner’s override, 2026-11-02)', () => {
  const tagged = lesson(5, { triggers: ['AFTER_LOSS', 'NEAR_DAILY_CAP'] })
  const t10 = lesson(10, { source_ref: T10_SOURCE })

  it('drops a moment of the day — not queued: the same moment once flat is shown', () => {
    expect(selectTip(state('NEAR_DAILY_CAP', { position: 'OPEN' }), [tagged], [LONG_AGO()], NOW)).toBeNull()
    expect(picked(selectTip(state('NEAR_DAILY_CAP', { position: 'FLAT' }), [tagged], [LONG_AGO()], NOW))).toBe(lessonId(5))
  })

  it('reads an unknown position as not open — a tip is a voice, never a gate', () => {
    expect(picked(selectTip(state('AFTER_LOSS', { position: 'UNKNOWN' }), [tagged], [LONG_AGO()], NOW))).toBe(lessonId(5))
  })

  it('lets the rotation speak, T10 first even ahead of a lesson never shown (R6)', () => {
    const choice = selectTip(state('ROTATION', { position: 'OPEN' }), [lesson(1), t10], [LONG_AGO(), shown(10, '2026-10-12', '10:00')], NOW)
    expect(picked(choice)).toBe(lessonId(10))
    expect(choice?.slot).toBe('TOAST')
  })

  it('gives T10 a one-day gap while open, and the setting’s gap while flat (R6)', () => {
    const yesterday = [LONG_AGO(), shown(10, '2026-10-19', '15:00')]
    expect(picked(selectTip(state('ROTATION', { position: 'OPEN' }), [lesson(1), t10], yesterday, NOW))).toBe(lessonId(10))
    expect(picked(selectTip(state('ROTATION', { position: 'FLAT' }), [lesson(1), t10], yesterday, NOW))).toBe(lessonId(1))
    const today = [LONG_AGO(), shown(10, DAY, '09:00')]
    expect(picked(selectTip(state('ROTATION', { position: 'OPEN' }), [lesson(1), t10], today, NOW))).toBe(lessonId(1))
  })
})

describe('the daily cap «حداکثر نکته در روز» (spec rule 2, R5, R7)', () => {
  const library = [1, 2, 3, 4, 5, 6].map((n) => lesson(n, { triggers: ['AFTER_LOSS', 'SECOND_LOSS_TODAY', 'MOOD_END_OF_DAY', 'PLANNED_WIN'] }))
  const counted = [shown(1, DAY, '10:00'), shown(2, DAY, '11:00', { trigger_code: 'PRE_SESSION', slot: 'TODAY_TOP' }), shown(3, DAY, '12:00')]

  it('refuses a counted tip once the day holds three, and never refuses the two stop moments', () => {
    expect(selectTip(state('AFTER_LOSS'), library, counted, NOW)).toBeNull()
    expect(selectTip(state('SECOND_LOSS_TODAY'), library, counted, NOW)).not.toBeNull()
    expect(selectTip(state('MOOD_END_OF_DAY'), library, counted, NOW)).not.toBeNull()
  })

  it('does not count the stop moments against the others', () => {
    const stops = [shown(1, DAY, '10:00', { trigger_code: 'MOOD_END_OF_DAY' }), shown(2, DAY, '11:00', { trigger_code: 'SECOND_LOSS_TODAY' }), shown(3, DAY, '12:00')]
    expect(selectTip(state('AFTER_LOSS'), library, stops, NOW)).not.toBeNull()
  })

  it('counts this account’s day only', () => {
    const elsewhere = counted.map((row) => ({ ...row, account_id: OTHER_ACCOUNT }))
    expect(selectTip(state('AFTER_LOSS'), library, elsewhere, NOW)).not.toBeNull()
  })

  it('turns every tip off at 0, the stop moments too', () => {
    const off = { max_per_day: 0, repeat_gap_days: 7 }
    expect(selectTip(state('MOOD_END_OF_DAY', { settings: off }), library, [LONG_AGO()], NOW)).toBeNull()
    expect(selectTip(state('ROTATION', { settings: off }), library, [LONG_AGO()], NOW)).toBeNull()
  })

  it('lets the rotation speak only while it leaves the last tip to a moment (R7)', () => {
    const one = [LONG_AGO(), shown(1, DAY, '10:00')]
    expect(selectTip(state('ROTATION'), library, one, NOW)).not.toBeNull()
    const two = [...one, shown(2, DAY, '11:00')]
    expect(selectTip(state('ROTATION'), library, two, NOW)).toBeNull()
    expect(selectTip(state('AFTER_LOSS'), library, two, NOW)).not.toBeNull()
    expect(selectTip(state('ROTATION', { settings: { max_per_day: 1, repeat_gap_days: 7 } }), library, [LONG_AGO()], NOW)).toBeNull()
  })
})

describe('once a day for a moment, many times for the rotation', () => {
  const library = [lesson(1, { triggers: ['AFTER_LOSS'] }), lesson(2, { triggers: ['AFTER_LOSS'] }), lesson(3)]

  it('answers nothing for a moment already shown today, and the rotation goes on', () => {
    const rows = [LONG_AGO(), shown(1, DAY, '10:00', { trigger_code: 'AFTER_LOSS', slot: 'RESULT_MOOD' })]
    expect(selectTip(state('AFTER_LOSS'), library, rows, NOW)).toBeNull()
    expect(selectTip(state('ROTATION'), library, [LONG_AGO(), shown(1, DAY, '10:00')], NOW)).not.toBeNull()
  })
})

describe('the repeat gap «فاصلهٔ تکرار» and its two exceptions (spec rule 3)', () => {
  const only = [lesson(1, { triggers: ['AFTER_LOSS', 'MOOD_END_OF_DAY', 'SECOND_LOSS_TODAY'] })]

  it('holds a lesson back for 7 broker days, and offers it on the 7th', () => {
    expect(selectTip(state('AFTER_LOSS'), only, [shown(1, '2026-10-14', '10:00')], NOW)).toBeNull()
    expect(picked(selectTip(state('AFTER_LOSS'), only, [shown(1, '2026-10-13', '10:00')], NOW))).toBe(lessonId(1))
  })

  it('runs the gap from the day he saw it — a reviewed day’s tip is filed on that day but seen today', () => {
    const reviewedLate = shown(1, '2026-10-06', '10:00', { shown_at: `${DAY}T09:00:00+03:30`, trigger_code: 'GREEN_DAY_CLOSE', slot: 'DAY_REVIEW' })
    expect(selectTip(state('AFTER_LOSS'), only, [reviewedLate], NOW)).toBeNull()
  })

  it('follows the setting', () => {
    const gap3 = { max_per_day: 3, repeat_gap_days: 3 }
    expect(picked(selectTip(state('AFTER_LOSS', { settings: gap3 }), only, [shown(1, '2026-10-17', '10:00')], NOW))).toBe(lessonId(1))
  })

  it('lets the most relevant lesson repeat under MOOD_END_OF_DAY and SECOND_LOSS_TODAY — even the same day', () => {
    const today = [shown(1, DAY, '10:00')]
    expect(picked(selectTip(state('MOOD_END_OF_DAY'), only, today, NOW))).toBe(lessonId(1))
    expect(picked(selectTip(state('SECOND_LOSS_TODAY'), only, today, NOW))).toBe(lessonId(1))
  })
})

describe('the candidates (spec rule 4) and their order', () => {
  it('never offers a DRAFT, an ARCHIVED, a deleted or another account’s lesson; an account’s own it does', () => {
    const library = [
      lesson(1, { status: 'DRAFT' }), lesson(2, { status: 'ARCHIVED' }), lesson(3, { deleted_at: '2026-10-02T09:00:00+03:30' }),
      lesson(4, { account_id: OTHER_ACCOUNT }), lesson(5, { account_id: ACCOUNT }),
    ]
    expect(picked(selectTip(state('ROTATION'), library, [LONG_AGO()], NOW))).toBe(lessonId(5))
    expect(selectTip(state('ROTATION'), library.slice(0, 4), [LONG_AGO()], NOW)).toBeNull()
  })

  it('offers only lessons tagged for a moment; the rotation offers every active one', () => {
    const library = [lesson(1), lesson(2, { triggers: ['PLANNED_WIN'] })]
    expect(picked(selectTip(state('PLANNED_WIN'), library, [LONG_AGO()], NOW))).toBe(lessonId(2))
    expect(selectTip(state('NO_PLAN_TRADE'), library, [LONG_AGO()], NOW)).toBeNull()
    expect(picked(selectTip(state('ROTATION'), library, [LONG_AGO()], NOW))).toBe(lessonId(1))
  })

  it('breaks ties: never shown → shown longest ago → fewest «الان نه» → lowest id', () => {
    const strong = (n: number) => lesson(n, { polarity: 'STRENGTH' })
    const old = '2026-10-01'
    expect(picked(selectTip(state('ROTATION'), [strong(1), strong(2)], [LONG_AGO(), shown(1, old, '10:00')], NOW))).toBe(lessonId(2))
    expect(picked(selectTip(state('ROTATION'), [strong(1), strong(2)], [LONG_AGO(), shown(1, old, '10:00'), shown(2, old, '09:00')], NOW))).toBe(lessonId(2))
    const notNow = { response: 'NOT_NOW' as const, responded_at: `${old}T10:05:00+03:30` }
    const sameTime = [LONG_AGO(), shown(1, old, '10:00', notNow), shown(2, old, '10:00')]
    expect(picked(selectTip(state('ROTATION'), [strong(1), strong(2)], sameTime, NOW))).toBe(lessonId(2))
    expect(picked(selectTip(state('ROTATION'), [strong(2), strong(1)], [LONG_AGO()], NOW))).toBe(lessonId(1))
  })
})

describe('the strength ratio (spec rule 7, G-RES)', () => {
  const weak = lesson(1, { triggers: ['AFTER_LOSS', 'MOOD_END_OF_DAY', 'PLANNED_WIN'] })
  const strong = lesson(2, { polarity: 'STRENGTH', triggers: ['AFTER_LOSS', 'MOOD_END_OF_DAY', 'PLANNED_WIN'] })
  // The week's share is made of archived lessons' showings, so lessons 1 and 2 stay outside their gap: 1 was shown
  // longest ago, so rule 4 alone offers it first.
  const others = [3, 4, 5].map((n) => lesson(n, { polarity: 'STRENGTH', status: 'ARCHIVED' }))
  const library = [weak, strong, ...others, lesson(6, { status: 'ARCHIVED' })]
  const week = (strengths: number, weaknesses: number) => [
    ...Array.from({ length: strengths }, (_, index) => shown(3 + (index % 3), '2026-10-15', '10:00')),
    ...Array.from({ length: weaknesses }, () => shown(6, '2026-10-16', '10:00')),
    shown(1, '2026-10-01', '10:00'),
    shown(2, '2026-10-02', '10:00'),
  ]

  it('puts STRENGTH first while the trailing week is under 67 %', () => {
    // lesson 2 shown later than lesson 1 would put 1 first by rule 4; the share puts 2 first
    expect(picked(selectTip(state('PLANNED_WIN'), library, week(1, 2), NOW))).toBe(lessonId(2))
  })

  it('orders by rule 4 at the target and above it', () => {
    expect(picked(selectTip(state('PLANNED_WIN'), library, week(67, 33), NOW))).toBe(lessonId(1))
    expect(picked(selectTip(state('PLANNED_WIN'), library, week(9, 0), NOW))).toBe(lessonId(1))
  })

  it('answers a loss with a STRENGTH lesson tagged for it, whatever the share', () => {
    expect(picked(selectTip(state('AFTER_LOSS'), library, week(9, 0), NOW))).toBe(lessonId(2))
  })

  it('leaves the Q1 stop rule as written — MOOD_END_OF_DAY is exempt', () => {
    expect(picked(selectTip(state('MOOD_END_OF_DAY'), library, week(1, 2), NOW))).toBe(lessonId(1))
  })
})

describe('PRE_SESSION falls back to a pinned lesson (spec rule 5), else silence', () => {
  it('offers the least recently shown pinned lesson not shown today', () => {
    const library = [lesson(1, { pinned: true }), lesson(2, { pinned: true }), lesson(3)]
    const rows = [LONG_AGO(), shown(1, '2026-10-19', '09:00'), shown(2, '2026-10-18', '09:00')]
    expect(picked(selectTip(state('PRE_SESSION'), library, rows, NOW))).toBe(lessonId(2))
    expect(picked(selectTip(state('PRE_SESSION'), library, [...rows, shown(2, DAY, '09:00', { trigger_code: 'ROTATION' })], NOW))).toBe(lessonId(1))
  })

  it('never offers the one pinned lesson twice in a day', () => {
    const rows = [LONG_AGO(), shown(1, DAY, '09:00')]
    expect(selectTip(state('PRE_SESSION'), [lesson(1, { pinned: true })], rows, NOW)).toBeNull()
  })

  it('is silent with nothing tagged and nothing pinned', () => {
    expect(selectTip(state('PRE_SESSION'), [lesson(3)], [LONG_AGO()], NOW)).toBeNull()
  })
})
