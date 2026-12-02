import { describe, expect, it } from 'vitest'

import { DayPauseChoiceSchema, DayPauseSchema, type DayPause } from './day-pause.ts'

/**
 * **The pause's schema refuses what 0088's CHECKs refuse** (PAUSE-1, D-1119; D-087) — a restore inserts only what passed
 * it, so a row the table would refuse mid-restore is refused here first, by the same rule under the same name.
 */
const ROW: DayPause = {
  id: '00000000-0000-4000-8000-000000000001', account_id: '00000000-0000-4000-8000-0000000000aa', broker_day: '2026-12-02',
  paused_at: '2026-12-02T12:00:00.000Z', span: 'TIMED', ends_at: '2026-12-02T12:30:00.000Z', ended_at: null, ended_by: null,
}
const takes = (over: Partial<DayPause>): boolean => DayPauseSchema.safeParse({ ...ROW, ...over }).success

describe('DayPauseSchema', () => {
  it('takes a pause, open or timed, cut short or not, its instants with milliseconds or without', () => {
    expect(takes({})).toBe(true)
    expect(takes({ paused_at: '2026-12-02T12:00:00Z', ends_at: '2026-12-02T12:30:00Z' })).toBe(true)
    expect(takes({ span: 'UNTIL_RESUMED', ends_at: '2026-12-02T22:00:00.000Z', ended_at: '2026-12-02T12:00:00.000Z', ended_by: 'DAY_END' })).toBe(true)
  })

  it('day_pause_from_is_utc and its siblings — UTC, three digits of milliseconds or none', () => {
    for (const bad of ['2026-12-02T14:00:00+02:00', '2026-12-02 12:00:00Z', '2026-12-02T12:00:00.0005Z', '2026-12-02T12:00:00.12Z', '2026-12-02T12:00Z']) {
      expect(takes({ paused_at: bad }), bad).toBe(false)
    }
    expect(takes({ ends_at: '2026-12-02T12:30:00.000+00:00' })).toBe(false)
    expect(takes({ ended_at: '2026-12-02T12:10:00.1Z', ended_by: 'OWNER' })).toBe(false)
  })

  it('day_pause_end_is_utc_and_after_its_start', () => {
    expect(takes({ ends_at: ROW.paused_at })).toBe(false)
    expect(takes({ ends_at: '2026-12-02T12:00:00.001Z' })).toBe(true)
  })

  it('day_pause_within_its_day — on its own day, give or take any zone, 25 hours at most', () => {
    expect(takes({ broker_day: '2020-01-01' })).toBe(false)
    expect(takes({ paused_at: '2026-12-01T00:00:00.000Z', ends_at: '2026-12-02T01:00:00.000Z' })).toBe(true)
    expect(takes({ paused_at: '2026-12-01T00:00:00.000Z', ends_at: '2026-12-02T01:00:00.001Z' })).toBe(false)
    expect(takes({ paused_at: '2026-11-30T23:59:59.999Z', ends_at: '2026-12-01T00:30:00.000Z' })).toBe(false)
    expect(takes({ paused_at: '2026-12-03T23:00:00.000Z', ends_at: '2026-12-04T00:00:00.001Z' })).toBe(false)
  })

  it('day_pause_cut_short_within_its_span, day_pause_ended_by_is_known, day_pause_ended_both_or_neither', () => {
    expect(takes({ ended_at: '2026-12-02T11:59:59.999Z', ended_by: 'OWNER' })).toBe(false)
    expect(takes({ ended_at: '2026-12-02T12:30:00.000Z', ended_by: 'OWNER' })).toBe(false)
    expect(takes({ ended_at: '2026-12-02T12:00:00.000Z', ended_by: 'OWNER' })).toBe(true)
    expect(DayPauseSchema.safeParse({ ...ROW, ended_at: '2026-12-02T12:10:00.000Z', ended_by: 'ROLLOVER' }).success).toBe(false)
    expect(takes({ ended_at: '2026-12-02T12:10:00.000Z' })).toBe(false)
    expect(takes({ ended_by: 'OWNER' })).toBe(false)
  })

  it('day_pause_span_is_known and day_pause_day_is_a_day', () => {
    expect(DayPauseSchema.safeParse({ ...ROW, span: 'FOREVER' }).success).toBe(false)
    expect(takes({ broker_day: '2026-02-30' })).toBe(false)
  })
})

describe('DayPauseChoiceSchema — only what the popover offers', () => {
  it('takes the open choice, the three spans and a minute of the day', () => {
    for (const choice of [{ until: 'resumed' }, { until: 'minutes', minutes: 15 }, { until: 'minutes', minutes: 30 }, { until: 'minutes', minutes: 60 }, { until: 'broker_minute', minute: 0 }, { until: 'broker_minute', minute: 1439 }]) {
      expect(DayPauseChoiceSchema.safeParse(choice).success, JSON.stringify(choice)).toBe(true)
    }
  })

  it('refuses any other span, a minute outside the day, and a field it does not know', () => {
    for (const choice of [{ until: 'minutes', minutes: 20 }, { until: 'broker_minute', minute: 1440 }, { until: 'broker_minute', minute: -1 }, { until: 'broker_minute', minute: 600.5 }, { until: 'resumed', ends_at: '2026-12-02T12:00:00Z' }, {}]) {
      expect(DayPauseChoiceSchema.safeParse(choice).success, JSON.stringify(choice)).toBe(false)
    }
  })
})
