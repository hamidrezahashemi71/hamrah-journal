import { describe, expect, it } from 'vitest'

import type { Reminder, ReminderView } from '../../../shared/schemas/reminder.ts'
import { AFTER_DUE_MS, LONGEST_WAIT_MS, nextReadIn, ringKey, ringsToShow } from './browserRings.ts'

/**
 * **The browser's side of a reminder** (FIELD-1C, Q2): a ring the server stamped is shown once per browser and only
 * while recent; the one timer waits until just after the soonest time to come — and does not run at all when nothing
 * waits.
 */
const NOW = new Date('2026-10-18T11:00:00Z')
const at = (secondsFromNow: number): string => new Date(NOW.getTime() + secondsFromNow * 1000).toISOString()
const view = (over: Partial<Reminder> = {}): ReminderView => ({
  account_id: '00000000-0000-4000-8000-0000000000aa', day: '2026-10-18', first_line: 'NFP',
  reminder: {
    id: '00000000-0000-4000-8000-000000000001', card_id: '00000000-0000-4000-8000-000000000002', wait_task_id: null, due_at: at(600), repeat: 'none',
    channel_browser: true, channel_telegram: true, status: 'pending', snoozed_until: null, fired_at: null, late: false,
    telegram_state: null, telegram_attempts: 0, telegram_next_at: null, created_at: at(-3600), updated_at: at(-3600), ...over,
  },
})

describe('ringsToShow', () => {
  it('shows a ring of the last minutes once — not again once shown, nor an old one, nor one not yet rung', () => {
    const rung = view({ status: 'fired', fired_at: at(-30) })
    expect(ringsToShow([rung], NOW, new Set())).toEqual([rung])
    expect(ringsToShow([rung], NOW, new Set([ringKey(rung) ?? '']))).toEqual([])
    expect(ringsToShow([view({ status: 'fired', fired_at: at(-301) })], NOW, new Set())).toEqual([])
    expect(ringsToShow([view()], NOW, new Set())).toEqual([])
  })

  it('shows a repeat’s ring though its next time is already set, and never a Telegram-only one', () => {
    const repeat = view({ repeat: 'daily', status: 'pending', due_at: at(86_400), fired_at: at(-5) })
    expect(ringsToShow([repeat], NOW, new Set())).toEqual([repeat])
    expect(ringsToShow([view({ status: 'fired', fired_at: at(-5), channel_browser: false })], NOW, new Set())).toEqual([])
  })

  it('takes a snooze’s ring as another ring of the same reminder', () => {
    const first = view({ status: 'fired', fired_at: at(-700) })
    const again = view({ status: 'fired', fired_at: at(-10) })
    expect(ringKey(first)).not.toBe(ringKey(again))
    expect(ringsToShow([again], NOW, new Set([ringKey(first) ?? '']))).toEqual([again])
  })
})

describe('nextReadIn', () => {
  it('waits until just after the soonest browser reminder — a snooze by its own time', () => {
    expect(nextReadIn([view({ due_at: at(600) }), view({ due_at: at(60) })], NOW)).toBe(60_000 + AFTER_DUE_MS)
    expect(nextReadIn([view({ status: 'snoozed', due_at: at(-60), snoozed_until: at(120), fired_at: at(-60) })], NOW)).toBe(120_000 + AFTER_DUE_MS)
  })

  it('reads at once for one already due, and never waits longer than six hours', () => {
    expect(nextReadIn([view({ due_at: at(-10) })], NOW)).toBe(AFTER_DUE_MS)
    expect(nextReadIn([view({ due_at: at(30 * 86_400) })], NOW)).toBe(LONGEST_WAIT_MS)
  })

  it('sets no timer when nothing waits for the browser', () => {
    expect(nextReadIn([], NOW)).toBeNull()
    expect(nextReadIn([view({ channel_browser: false })], NOW)).toBeNull()
    expect(nextReadIn([view({ status: 'fired', fired_at: at(-5) })], NOW)).toBeNull()
  })
})
