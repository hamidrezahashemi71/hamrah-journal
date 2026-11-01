import { describe, expect, it } from 'vitest'

import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../broker-day.ts'
import { edgeRunDue, edgeWindow, weekRowEnds, weekStartOf } from './window.ts'

/**
 * **The week, the window, and when it runs** (SIG-C item 1; the owner's rulings R1 and R4 of 2026-11-02, D-888). Broker
 * clock throughout: 2026-10-31 is a Saturday.
 */

const at = (day: string, hhmm: string): number => brokerMidnight(day) + Number(hhmm.slice(0, 2)) * 3600 + Number(hhmm.slice(3, 5)) * 60
const SATURDAY = at('2026-10-31', '00:00')

/** `count` weekdays with bars, the newest the Friday before `SATURDAY`. */
function weekdays(count: number): string[] {
  const days: string[] = []
  for (let time = SATURDAY - DAY_SECONDS; days.length < count; time -= DAY_SECONDS) {
    const weekday = new Date(time * 1000).getUTCDay()
    if (weekday !== 0 && weekday !== 6) days.unshift(brokerDayOfUnix(time))
  }
  return days
}

describe('the week begins at broker Saturday 00:00', () => {
  it.each([
    ['Saturday 00:00', at('2026-10-31', '00:00'), '2026-10-31'],
    ['Sunday 15:00', at('2026-11-01', '15:00'), '2026-10-31'],
    ['Monday 09:29', at('2026-11-02', '09:29'), '2026-10-31'],
    ['Friday 23:59', at('2026-10-30', '23:59'), '2026-10-24'],
  ])('%s is in the week of %s', (_, brokerNow, saturday) => {
    expect(brokerDayOfUnix(weekStartOf(brokerNow))).toBe(saturday)
  })
})

describe('it runs on the weekend, or caught up before 09:30 on a weekday — never in his session', () => {
  it.each([
    ['Saturday 00:59 — R4\'s hour: Friday\'s last bar may not be final by a skewed clock', at('2026-10-31', '00:59'), false],
    ['Saturday 01:00', at('2026-10-31', '01:00'), true],
    ['Sunday 23:59', at('2026-11-01', '23:59'), true],
    ['Monday 09:29', at('2026-11-02', '09:29'), true],
    ['Monday 09:30', at('2026-11-02', '09:30'), false],
    ['Friday 10:00', at('2026-10-30', '10:00'), false],
    ['Friday 23:59', at('2026-10-30', '23:59'), false],
  ])('%s → %s', (_, brokerNow, due) => {
    expect(edgeRunDue(brokerNow)).toBe(due)
  })
})

describe('the window: the 60 newest days with bars before the Saturday, proved by a 61st', () => {
  it('is the 60 newest when 61 exist', () => {
    const days = weekdays(61)
    expect(edgeWindow(days, SATURDAY)).toEqual({ from: days[1], to: '2026-10-30', days: days.slice(1) })
  })

  it('is absent with 60 — MetaTrader\'s history does not prove day 1 whole — never a shorter window', () => {
    expect(edgeWindow(weekdays(60), SATURDAY)).toBeNull()
    expect(edgeWindow([], SATURDAY)).toBeNull()
  })

  it('never reads the Saturday or a later day: a Monday catch-up gives Saturday\'s window', () => {
    const days = weekdays(61)
    expect(edgeWindow([...days, '2026-10-31', '2026-11-02'], weekStartOf(at('2026-11-02', '09:00')))).toEqual(edgeWindow(days, SATURDAY))
  })

  it('counts the week written by a row ending in the seven days before its Saturday', () => {
    expect(weekRowEnds(SATURDAY)).toEqual({ from: '2026-10-24', to: '2026-10-30' })
  })
})
