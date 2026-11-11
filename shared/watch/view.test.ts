import { describe, expect, it } from 'vitest'

import { brokerDayOfUnix, brokerMidnight } from '../broker-day.ts'
import type { DayWatchRow } from '../schemas/day-watch.ts'
import { DETECT_FROM_MINUTE, DETECT_MINUTES, DETECT_TO_MINUTE } from '../sp2l/detect-window.ts'
import { brokerDayOfTab, dayWatchView as viewWithToday, fullyWatchedDays, watchVerdictOf, type DayWatchInput } from './view.ts'

/**
 * **The watch verdict** (WATCH-1, D-955; the owner's R2, R4, R6).
 *
 * Red-proofs, each a mutation of `view.ts` run against this file alone, each red: «کامل» at 281 minutes (`>= DETECT_MINUTES
 * - 1`); FULL without the proposal; a clock-only row read as a look (`row === null` alone); the weekend not OPEN; a day
 * before the first watched day judged; the broker clock read through this machine's zone; a day not over with no read
 * said «نبود» (`day >= today` dropped, D-956).
 */
const DAY = '2026-11-11' // a Wednesday
const FIRST = '2026-11-11'
const at = (day: string, minute: number): number => brokerMidnight(day) + minute * 60
/** Every day here is over unless a case says otherwise: "today" a month on. */
const dayWatchView = (input: Omit<DayWatchInput, 'today'> & { today?: string }) => viewWithToday({ today: '2026-12-11', ...input })

const row = (over: Partial<DayWatchRow> = {}): DayWatchRow => ({
  account_id: 'a', broker_day: DAY, first_read_time: at(DAY, 9 * 60 + 30), last_read_time: at(DAY, DETECT_TO_MINUTE),
  clock_reads: 2, detector_minutes: DETECT_MINUTES, last_detector_time: at(DAY, DETECT_TO_MINUTE), ...over,
})

describe('the verdict', () => {
  it('a whole day: every one of the 282 minutes and the proposal — FULL', () => {
    expect(DETECT_MINUTES).toBe(282)
    expect(watchVerdictOf(row(), true)).toBe('FULL')
  })

  it('one dropped minute is PARTIAL — R2 is strict', () => {
    expect(watchVerdictOf(row({ detector_minutes: DETECT_MINUTES - 1 }), true)).toBe('PARTIAL')
  })

  it('every minute but no proposal is PARTIAL', () => {
    expect(watchVerdictOf(row(), false)).toBe('PARTIAL')
  })

  it('no row, and a row a clock reading alone made, are NONE — a measured clock is not a look', () => {
    expect(watchVerdictOf(null, true)).toBe('NONE')
    expect(watchVerdictOf(row({ first_read_time: null, last_read_time: null, detector_minutes: 0, last_detector_time: null, clock_reads: 3 }), true)).toBe('NONE')
  })
})

describe('the view', () => {
  it('names the first and last look on the broker’s clock, and the facts beside them', () => {
    expect(dayWatchView({ day: DAY, row: row({ first_read_time: at(DAY, 9 * 60 + 31), last_read_time: at(DAY, 15 * 60 + 10), detector_minutes: 200 }), proposal: true, firstDay: FIRST })).toEqual({
      state: 'PARTIAL', from: '09:31', to: '15:10', detector_minutes: 200, detector_of: 282, proposal: true, clock_reads: 2,
    })
  })

  it('NONE has no times — and keeps the clock readings a sync made', () => {
    const clockOnly = row({ first_read_time: null, last_read_time: null, detector_minutes: 0, last_detector_time: null, clock_reads: 1 })
    expect(dayWatchView({ day: DAY, row: clockOnly, proposal: false, firstDay: FIRST })).toEqual({
      state: 'NONE', from: null, to: null, detector_minutes: 0, detector_of: 282, proposal: false, clock_reads: 1,
    })
    expect(dayWatchView({ day: '2026-11-12', row: null, proposal: false, firstDay: FIRST })).toMatchObject({ state: 'NONE', clock_reads: 0 })
  })

  it('a weekend and a day before the first watched day are OPEN — never «نبود»', () => {
    expect(dayWatchView({ day: '2026-11-14', row: null, proposal: false, firstDay: FIRST })).toEqual({ state: 'OPEN' })
    expect(dayWatchView({ day: '2026-11-15', row: row({ broker_day: '2026-11-15' }), proposal: true, firstDay: FIRST })).toEqual({ state: 'OPEN' })
    expect(dayWatchView({ day: '2026-11-05', row: null, proposal: false, firstDay: FIRST })).toEqual({ state: 'OPEN' })
  })

  it('an account the pass has never watched has no view at all', () => {
    expect(dayWatchView({ day: DAY, row: null, proposal: false, firstDay: null })).toBeNull()
  })
})

describe('a day not over yet (D-956: the screen and day.md say the same)', () => {
  it('with no read says nothing — no «نبود» at 08:00 on a morning not begun, nor of a day still ahead', () => {
    expect(dayWatchView({ day: DAY, row: null, proposal: false, firstDay: FIRST, today: DAY })).toEqual({ state: 'OPEN' })
    expect(dayWatchView({ day: '2026-11-12', row: null, proposal: false, firstDay: FIRST, today: DAY })).toEqual({ state: 'OPEN' })
  })

  it('with a read says how far it has come', () => {
    expect(dayWatchView({ day: DAY, row: row({ last_read_time: at(DAY, 662), detector_minutes: 31, last_detector_time: at(DAY, 662) }), proposal: true, firstDay: FIRST, today: DAY })).toMatchObject({ state: 'PARTIAL', from: '09:30', to: '11:02' })
  })

  it('the day after, the same day with no read is «نبود»', () => {
    expect(dayWatchView({ day: DAY, row: null, proposal: false, firstDay: '2026-11-10', today: '2026-11-12' })).toMatchObject({ state: 'NONE' })
  })
})

describe('SIG-C’s exit criterion counts only FULL days', () => {
  it('in day order, nothing else', () => {
    const full = dayWatchView({ day: DAY, row: row(), proposal: true, firstDay: FIRST })
    const partial = dayWatchView({ day: '2026-11-12', row: row({ broker_day: '2026-11-12', first_read_time: at('2026-11-12', 600), last_read_time: at('2026-11-12', 700), last_detector_time: at('2026-11-12', 700) }), proposal: false, firstDay: FIRST })
    expect(fullyWatchedDays([{ day: '2026-11-13', view: full }, { day: '2026-11-12', view: partial }, { day: DAY, view: full }, { day: '2026-11-14', view: { state: 'OPEN' } }, { day: '2026-11-16', view: null }])).toEqual([DAY, '2026-11-13'])
  })
})

describe('a tab’s day is the broker day of that name (D-631)', () => {
  it('the whole window, 09:30–15:13 broker, falls on the same Tehran date at +02:00 and at +03:00', () => {
    const TEHRAN_MINUTES = 3 * 60 + 30
    for (const brokerOffset of [120, 180]) {
      for (const minute of [9 * 60 + 30, DETECT_FROM_MINUTE, DETECT_TO_MINUTE]) {
        const instant = at(DAY, minute) - brokerOffset * 60
        // Tehran's wall clock as seconds read in UTC — the calendar date `brokerDayOfUnix` reads off any such clock.
        const tehranDate = brokerDayOfUnix(instant + TEHRAN_MINUTES * 60)
        expect(tehranDate, `${String(brokerOffset)} / ${String(minute)}`).toBe(brokerDayOfTab(DAY))
      }
    }
  })
})
