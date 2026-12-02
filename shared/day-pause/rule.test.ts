import { describe, expect, it } from 'vitest'

import { DAY_MINUTES, type DayPause } from '../schemas/day-pause.ts'
import { asksBeforeResume, dayEndMs, dayMinuteMs, endOf, inForceAt, openedDuringPause, pauseEndOf, pausesOverlap, type DayEdge } from './rule.ts'

/**
 * **«مکث», the pure rule** (PAUSE-1, D-1119) — on his own clock: the active account's broker is UTC+2 (offset 120), so the
 * broker day 2026-12-02 runs 2026-12-01T22:00Z … 2026-12-02T22:00Z, and its end is 01:30 Tehran.
 */
const EDGE: DayEdge = { day: '2026-12-02', clock: { zone: 'broker', offset_minutes: 120 } }
/** A broker wall time of that day, as the UTC instant it is. */
const broker = (hhmm: string): number => Date.parse(`2026-12-02T${hhmm}:00.000Z`) - 120 * 60_000
const iso = (ms: number): string => new Date(ms).toISOString()
const pause = (from: string, to: string, extra: Partial<DayPause> = {}): DayPause => ({
  id: '00000000-0000-4000-8000-000000000001', account_id: '00000000-0000-4000-8000-0000000000aa', broker_day: '2026-12-02',
  paused_at: iso(broker(from)), span: 'TIMED', ends_at: iso(broker(to)), ended_at: null, ended_by: null, ...extra,
})

describe('the day and its clock', () => {
  it('a broker day starts at its broker midnight and ends at the next — 01:30 Tehran on his account', () => {
    expect(iso(dayMinuteMs(EDGE, 0))).toBe('2026-12-01T22:00:00.000Z')
    expect(iso(dayEndMs(EDGE))).toBe('2026-12-02T22:00:00.000Z')
    expect(iso(dayMinuteMs(EDGE, 14 * 60 + 45))).toBe('2026-12-02T12:45:00.000Z')
  })

  it("an account bound to no login keeps his own wall clock — its own midnight, never a fixed offset", () => {
    const local: DayEdge = { day: '2026-12-02', clock: { zone: 'local' } }
    expect(dayMinuteMs(local, 0)).toBe(new Date(2026, 11, 2).getTime())
    expect(dayEndMs(local)).toBe(new Date(2026, 11, 3).getTime())
    expect(dayMinuteMs(local, 14 * 60 + 45)).toBe(new Date(2026, 11, 2, 14, 45).getTime())
  })
})

describe('pauseEndOf — the end a choice makes, or why not', () => {
  const now = broker('14:00')

  it('«تا خودم ادامه دهم» ends at the trading day\'s end', () => {
    expect(pauseEndOf({ until: 'resumed' }, now, EDGE)).toEqual({ span: 'UNTIL_RESUMED', ends_ms: dayEndMs(EDGE) })
  })

  it('15 / 30 / 60 minutes are TIMED, from now', () => {
    expect(pauseEndOf({ until: 'minutes', minutes: 15 }, now, EDGE)).toEqual({ span: 'TIMED', ends_ms: broker('14:15') })
    expect(pauseEndOf({ until: 'minutes', minutes: 60 }, now, EDGE)).toEqual({ span: 'TIMED', ends_ms: broker('15:00') })
  })

  it('a choice that would pass the day\'s end is refused — never clamped, never carried into tomorrow', () => {
    expect(pauseEndOf({ until: 'minutes', minutes: 60 }, broker('23:30'), EDGE)).toEqual({ refused: 'PAST_DAY_END' })
    // Ending AT the day's end is an open pause by another name: refused as well.
    expect(pauseEndOf({ until: 'minutes', minutes: 30 }, broker('23:30'), EDGE)).toEqual({ refused: 'PAST_DAY_END' })
    expect(pauseEndOf({ until: 'minutes', minutes: 15 }, broker('23:30'), EDGE)).toEqual({ span: 'TIMED', ends_ms: broker('23:45') })
  })

  it('«تا ساعت …»: later than now and before the day\'s end, else which of the two', () => {
    expect(pauseEndOf({ until: 'broker_minute', minute: 14 * 60 + 45 }, now, EDGE)).toEqual({ span: 'TIMED', ends_ms: broker('14:45') })
    expect(pauseEndOf({ until: 'broker_minute', minute: 14 * 60 }, now, EDGE)).toEqual({ refused: 'NOT_LATER' })
    expect(pauseEndOf({ until: 'broker_minute', minute: 13 * 60 }, now, EDGE)).toEqual({ refused: 'NOT_LATER' })
    expect(pauseEndOf({ until: 'broker_minute', minute: DAY_MINUTES - 1 }, now, EDGE)).toEqual({ span: 'TIMED', ends_ms: broker('23:59') })
    expect(pauseEndOf({ until: 'broker_minute', minute: DAY_MINUTES }, now, EDGE)).toEqual({ refused: 'PAST_DAY_END' })
  })
})

describe('in force, and how it ended', () => {
  const timed = pause('14:00', '14:30')

  it('in force from its first instant to the last before its effective end (half-open)', () => {
    expect(inForceAt(timed, broker('14:00'))).toBe(true)
    expect(inForceAt(timed, broker('14:30') - 1)).toBe(true)
    expect(inForceAt(timed, broker('14:30'))).toBe(false)
    expect(inForceAt(timed, broker('14:00') - 1)).toBe(false)
    const cut = { ...timed, ended_at: iso(broker('14:10')), ended_by: 'OWNER' as const }
    expect(inForceAt(cut, broker('14:10') - 1)).toBe(true)
    expect(inForceAt(cut, broker('14:10'))).toBe(false)
  })

  it('compares instants with and without milliseconds truly', () => {
    const plain = { ...timed, paused_at: '2026-12-02T12:00:00Z', ends_at: '2026-12-02T12:30:00Z' }
    expect(inForceAt(plain, Date.parse('2026-12-02T12:29:59.999Z'))).toBe(true)
    expect(inForceAt(plain, Date.parse('2026-12-02T12:30:00.000Z'))).toBe(false)
  })

  it('endOf: in force first; then the press that cut it short; then its own time, or the day running out', () => {
    expect(endOf(timed, broker('14:29'))).toEqual({ by: 'IN_FORCE' })
    expect(endOf({ ...timed, ended_at: iso(broker('14:10')), ended_by: 'OWNER' }, broker('14:20'))).toEqual({ by: 'OWNER', at_ms: broker('14:10') })
    expect(endOf({ ...timed, ended_at: iso(broker('14:12')), ended_by: 'DAY_END' }, broker('14:20'))).toEqual({ by: 'DAY_END', at_ms: broker('14:12') })
    expect(endOf(timed, broker('14:30'))).toEqual({ by: 'TIMED', at_ms: broker('14:30') })
    const open = { ...timed, span: 'UNTIL_RESUMED' as const, ends_at: iso(dayEndMs(EDGE)) }
    expect(endOf(open, dayEndMs(EDGE) - 1)).toEqual({ by: 'IN_FORCE' })
    expect(endOf(open, dayEndMs(EDGE))).toEqual({ by: 'DAY_ROLLOVER', at_ms: dayEndMs(EDGE) })
  })

  it('his play asks first only while a TIMED pause is still in force', () => {
    expect(asksBeforeResume(timed, broker('14:10'))).toBe(true)
    expect(asksBeforeResume(timed, broker('14:30'))).toBe(false)
    expect(asksBeforeResume({ ...timed, span: 'UNTIL_RESUMED' }, broker('14:10'))).toBe(false)
    const resumed: DayPause = { ...timed, ended_at: iso(broker('14:05')), ended_by: 'OWNER' }
    expect(asksBeforeResume(resumed, broker('14:10'))).toBe(false)
  })
})

describe('two pauses meet by their effective ends, on both sides', () => {
  // The reviewer's pair (§12.2 MAJOR 1): A 14:00 → 15:00 cut short at 14:10, B 14:20 → 14:40 — legal in either order.
  const a = pause('14:00', '15:00', { ended_at: iso(broker('14:10')), ended_by: 'OWNER' })
  const b = pause('14:20', '14:40')

  it('the legal pair does not meet, whichever is asked first', () => {
    expect(pausesOverlap(a, b)).toBe(false)
    expect(pausesOverlap(b, a)).toBe(false)
  })

  it('touching pauses do not meet; one minute inside does', () => {
    expect(pausesOverlap(pause('14:00', '14:30'), pause('14:30', '14:45'))).toBe(false)
    expect(pausesOverlap(pause('14:00', '14:31'), pause('14:30', '14:45'))).toBe(true)
    expect(pausesOverlap(pause('14:30', '14:45'), pause('14:00', '14:31'))).toBe(true)
  })
})

describe('«در مکث باز شد» — a hand trade opened inside a pause', () => {
  const pauses = [pause('14:00', '14:30')]
  const trade = { account_id: pauses[0]?.account_id ?? '', from_plan_card_id: null }

  it('at both edges, its instant with his offset read by Date.parse', () => {
    expect(openedDuringPause({ ...trade, occurred_at: '2026-12-02T15:30:00+03:30' }, pauses)).toBe(true) // 14:00 broker
    expect(openedDuringPause({ ...trade, occurred_at: '2026-12-02T15:59:59+03:30' }, pauses)).toBe(true)
    expect(openedDuringPause({ ...trade, occurred_at: '2026-12-02T16:00:00+03:30' }, pauses)).toBe(false) // 14:30 broker
    expect(openedDuringPause({ ...trade, occurred_at: '2026-12-02T15:29:59+03:30' }, pauses)).toBe(false)
  })

  it('never for a plan\'s trade, nor for another account\'s pause', () => {
    expect(openedDuringPause({ ...trade, from_plan_card_id: '00000000-0000-4000-8000-0000000000bb', occurred_at: '2026-12-02T15:40:00+03:30' }, pauses)).toBe(false)
    expect(openedDuringPause({ ...trade, account_id: '00000000-0000-4000-8000-0000000000cc', occurred_at: '2026-12-02T15:40:00+03:30' }, pauses)).toBe(false)
  })
})
