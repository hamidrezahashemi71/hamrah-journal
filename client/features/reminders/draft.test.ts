import { describe, expect, it } from 'vitest'

import { nowIsoWithOffset } from '../../../shared/time.ts'
import { draftFromValues, draftOf, draftValuesOf, freshDraft, inputOf, sameDraft } from './draft.ts'

/**
 * **A reminder's fields** (FIELD-1C): the brief's default of an hour from now, a time that does not read or has passed
 * refused before any request, and an unchanged reminder never sent again — so editing a note's words cannot reset one.
 */
const NOW = new Date(2026, 9, 18, 10, 20, 30)

describe('freshDraft', () => {
  it('is an hour from now at the next whole minute, both channels, once — and off until ticked', () => {
    expect(freshDraft(NOW)).toEqual({ on: false, date: '2026-10-18', time: '11:21', repeat: 'none', browser: true, telegram: true })
    expect(freshDraft(new Date(2026, 9, 18, 23, 30, 0)).date).toBe('2026-10-19')
  })
})

describe('inputOf', () => {
  const draft = { ...freshDraft(NOW), on: true }

  it('is the instant on his clock, with its repeat and channels', () => {
    expect(inputOf({ ...draft, repeat: 'weekdays', telegram: false }, NOW)).toEqual({
      input: { due_at: nowIsoWithOffset(new Date(2026, 9, 18, 11, 21)), repeat: 'weekdays', channels: { browser: true, telegram: false } },
    })
  })

  it('refuses a time that does not read, one already gone, and no channel', () => {
    expect(inputOf({ ...draft, time: '25:00' }, NOW)).toEqual({ problem: 'time' })
    expect(inputOf({ ...draft, date: '2026-02-30' }, NOW)).toEqual({ problem: 'time' })
    expect(inputOf({ ...draft, time: '10:20' }, NOW)).toEqual({ problem: 'past' })
    expect(inputOf({ ...draft, browser: false, telegram: false }, NOW)).toEqual({ problem: 'channel' })
  })
})

describe('sameDraft and the draft round trip', () => {
  it('takes an off reminder as the same whatever its fields, and any change of an on one as a change', () => {
    const off = freshDraft(NOW)
    expect(sameDraft(off, { ...off, time: '12:00' })).toBe(true)
    const on = { ...off, on: true }
    expect(sameDraft(on, { ...on })).toBe(true)
    expect(sameDraft(on, { ...on, repeat: 'daily' })).toBe(false)
    expect(sameDraft(on, off)).toBe(false)
  })

  it('opens an existing reminder at the time it rings next, and comes back whole from a stored draft', () => {
    const due = nowIsoWithOffset(new Date(2026, 9, 19, 9, 0))
    const opened = draftOf({
      id: '00000000-0000-4000-8000-000000000001', card_id: '00000000-0000-4000-8000-000000000002', wait_task_id: null, due_at: due, repeat: 'daily',
      channel_browser: false, channel_telegram: true, status: 'pending', snoozed_until: null, fired_at: null, late: false,
      telegram_state: null, telegram_attempts: 0, telegram_next_at: null, created_at: due, updated_at: due,
    }, NOW)
    expect(opened).toEqual({ on: true, date: '2026-10-19', time: '09:00', repeat: 'daily', browser: false, telegram: true })
    expect(draftFromValues(draftValuesOf(opened), freshDraft(NOW))).toEqual(opened)
    expect(draftFromValues({}, opened)).toEqual(opened)
  })

  /** UX-7 item 10 (D-848): the clock's default is not his edit — a minute later must not make an emptied note ask. */
  it('keeps no date or time for an unticked reminder, and gives it the form’s own default back', () => {
    const later = new Date(NOW.getTime() + 61_000)
    expect(draftValuesOf(freshDraft(NOW))).toEqual(draftValuesOf(freshDraft(later)))
    expect(draftFromValues(draftValuesOf(freshDraft(NOW)), freshDraft(later))).toEqual(freshDraft(later))
    const ticked = { ...freshDraft(NOW), on: true }
    expect(draftFromValues(draftValuesOf(ticked), freshDraft(later))).toEqual(ticked)
  })
})
