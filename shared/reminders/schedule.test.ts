import { describe, expect, it } from 'vitest'

import type { Reminder } from '../schemas/reminder.ts'
import { nowIsoWithOffset } from '../time.ts'
import { canSnooze, done, firstLine, isDue, nextOccurrence, ring, ringsAt, snooze } from './schedule.ts'

/**
 * **A reminder's clock** (FIELD-1C, D-587). Dates are built from his local wall clock — `new Date(y, m, d, h, min)` —
 * so the repeats are proved on the clock he set them by, whatever zone the test machine is in.
 * 2026-10-16 is a Friday, 2026-10-19 a Monday.
 */
const local = (day: number, hour: number, minute = 0): Date => new Date(2026, 9, day, hour, minute)
const iso = (date: Date): string => nowIsoWithOffset(date)

const reminder = (over: Partial<Reminder> = {}): Reminder => ({
  id: '00000000-0000-4000-8000-000000000001', card_id: '00000000-0000-4000-8000-000000000002', wait_task_id: null, due_at: iso(local(16, 9)), repeat: 'none',
  channel_browser: true, channel_telegram: true, status: 'pending', snoozed_until: null, fired_at: null, late: false,
  telegram_state: null, telegram_attempts: 0, telegram_next_at: null, created_at: iso(local(15, 9)), updated_at: iso(local(15, 9)), ...over,
})

describe('nextOccurrence', () => {
  it('daily: the next day at the same wall-clock time', () => {
    expect(nextOccurrence(local(16, 9), 'daily', local(16, 9))).toEqual(local(17, 9))
    expect(nextOccurrence(local(16, 9), 'daily', local(16, 8))).toEqual(local(16, 9))
  })

  it('weekdays: Friday 09:00 goes on to Monday 09:00 — never Saturday or Sunday', () => {
    expect(nextOccurrence(local(16, 9), 'weekdays', local(16, 9))).toEqual(local(19, 9))
    expect(nextOccurrence(local(19, 9), 'weekdays', local(19, 9))).toEqual(local(20, 9))
  })

  it('a time missed by days moves on to the first one after now, once', () => {
    expect(nextOccurrence(local(10, 9), 'daily', local(18, 12))).toEqual(local(19, 9))
    expect(nextOccurrence(local(10, 9), 'weekdays', local(17, 12))).toEqual(local(19, 9))
  })
})

describe('isDue', () => {
  it('a pending one at its time, a snoozed one at its snooze, a fired or done one never', () => {
    expect(isDue(reminder(), local(16, 8, 59))).toBe(false)
    expect(isDue(reminder(), local(16, 9))).toBe(true)
    const snoozed = reminder({ status: 'snoozed', snoozed_until: iso(local(16, 9, 10)), fired_at: iso(local(16, 9)) })
    expect(isDue(snoozed, local(16, 9, 9))).toBe(false)
    expect(isDue(snoozed, local(16, 9, 10))).toBe(true)
    expect(isDue(reminder({ status: 'fired', fired_at: iso(local(16, 9)) }), local(17, 9))).toBe(false)
    expect(isDue(reminder({ status: 'done' }), local(17, 9))).toBe(false)
  })
})

describe('ring', () => {
  it('fires a one-off, on time, with its Telegram send due now', () => {
    const rung = ring(reminder(), local(16, 9, 1), true)
    expect(rung).toMatchObject({ status: 'fired', due_at: iso(local(16, 9)), late: false, fired_at: iso(local(16, 9, 1)), telegram_state: 'pending', telegram_attempts: 0, telegram_next_at: iso(local(16, 9, 1)) })
  })

  it('is late more than two minutes after its time — the service was down', () => {
    expect(ring(reminder(), local(16, 9, 2), true).late).toBe(false)
    expect(ring(reminder(), local(16, 9, 3), true).late).toBe(true)
    expect(ring(reminder(), local(18, 12), true).late).toBe(true)
  })

  it('says «ارسال نشد» at once when Telegram is not set up, and nothing of Telegram on a browser-only one', () => {
    expect(ring(reminder(), local(16, 9), false)).toMatchObject({ telegram_state: 'failed', telegram_next_at: null })
    expect(ring(reminder({ channel_telegram: false }), local(16, 9), true)).toMatchObject({ telegram_state: null, telegram_attempts: 0 })
  })

  it('puts a repeating one back to pending at its next time — Friday to Monday for weekdays', () => {
    expect(ring(reminder({ repeat: 'daily' }), local(16, 9), true)).toMatchObject({ status: 'pending', due_at: iso(local(17, 9)), fired_at: iso(local(16, 9)) })
    expect(ring(reminder({ repeat: 'weekdays' }), local(16, 9), true)).toMatchObject({ status: 'pending', due_at: iso(local(19, 9)) })
  })

  it('rings a repeat missed over a weekend once, late, and moves it to the next weekday after now', () => {
    const rung = ring(reminder({ repeat: 'weekdays', due_at: iso(local(16, 9)) }), local(19, 10), true)
    expect(rung).toMatchObject({ status: 'pending', late: true, due_at: iso(local(20, 9)) })
  })

  it('a snoozed repeat rings and keeps the next time it already had', () => {
    const snoozed = reminder({ repeat: 'daily', status: 'snoozed', due_at: iso(local(17, 9)), snoozed_until: iso(local(16, 9, 10)), fired_at: iso(local(16, 9)) })
    expect(ring(snoozed, local(16, 9, 10), true)).toMatchObject({ status: 'pending', due_at: iso(local(17, 9)), snoozed_until: null, late: false })
  })
})

describe('canSnooze', () => {
  it('only a ring: a fired one, a snoozed one, a repeat that has rung — never a one-off before its time, nor a done one', () => {
    expect(canSnooze(reminder({ status: 'fired', fired_at: iso(local(16, 9)) }))).toBe(true)
    expect(canSnooze(reminder({ status: 'snoozed', snoozed_until: iso(local(16, 9, 10)), fired_at: iso(local(16, 9)) }))).toBe(true)
    expect(canSnooze(reminder({ repeat: 'daily', fired_at: iso(local(16, 9)), due_at: iso(local(17, 9)) }))).toBe(true)
    expect(canSnooze(reminder())).toBe(false)
    expect(canSnooze(reminder({ repeat: 'daily' }))).toBe(false)
    expect(canSnooze(reminder({ status: 'done' }))).toBe(false)
  })
})

describe('snooze and done', () => {
  it('snoozes ten minutes from now, and done leaves nothing to ring', () => {
    const snoozed = snooze(reminder({ status: 'fired', fired_at: iso(local(16, 9)) }), local(16, 9, 5))
    expect(snoozed).toMatchObject({ status: 'snoozed', snoozed_until: iso(local(16, 9, 15)) })
    expect(ringsAt(snoozed)).toBe(iso(local(16, 9, 15)))
    expect(done(snoozed, local(16, 9, 6))).toMatchObject({ status: 'done', snoozed_until: null })
  })
})

describe('firstLine', () => {
  it('is the first line with words in it, trimmed, at most 120 characters', () => {
    expect(firstLine('\n  گزارش NFP ساعت 16:00  \nبقیه')).toBe('گزارش NFP ساعت 16:00')
    expect(firstLine('a'.repeat(120))).toBe('a'.repeat(120))
    expect(firstLine('a'.repeat(121))).toBe(`${'a'.repeat(119)}…`)
    expect(firstLine('')).toBe('')
  })
})
