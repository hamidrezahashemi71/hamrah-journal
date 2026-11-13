import { describe, expect, it } from 'vitest'

import { brokerStampIso } from '../broker-clock.ts'
import { brokerMidnight } from '../broker-day.ts'
import type { CalendarEvent, Importance } from './calendar.ts'
import { clockOf, newsDays, newsLineOf, newsOf, type CalendarCoverage } from './news-days.ts'

/**
 * WRAP-2 item 2 (D-565): a news day is read off the calendar file, for the account's currencies, on days the file
 * covers whole — and his time is the broker's moved by the measured offset.
 */
const DAY = '2026-10-15'
const MIDNIGHT = brokerMidnight(DAY)
const at = (hhmm: string): number => MIDNIGHT + Number(hhmm.slice(0, 2)) * 3600 + Number(hhmm.slice(3)) * 60
const release = (value_id: string, hhmm: string, currency = 'USD', name = 'CPI m/m', importance: Importance = 'HIGH'): CalendarEvent =>
  ({ value_id, event_id: '1', at_unix: at(hhmm), currency, code: 'cpi-mm', name, importance })
/** Tehran, UTC+3:30, as `nowIsoWithOffset` says it there. */
const tehran = (instant: Date): string => `${brokerStampIso(instant.getTime() / 1000 + 210 * 60)}+03:30`
const covering = (...events: CalendarEvent[]): CalendarCoverage => ({ from_unix: MIDNIGHT - 35 * 86_400, to_unix: MIDNIGHT + 7 * 86_400, events })
const read = (calendar: CalendarCoverage | null, over: Partial<Parameters<typeof newsDays>[0]> = {}) =>
  newsDays({ calendar, currencies: new Set(['USD']), ignored: new Set(), days: [DAY], offsetMinutes: 180, localIso: tehran, ...over })[DAY]

describe('newsDays', () => {
  it('lists the day’s releases on his currencies in time order, each at his own time — the broker’s UTC+3 is his 30 minutes later', () => {
    const day = read(covering(release('2', '15:30', 'USD', 'Retail Sales'), release('1', '15:30'), release('3', '11:00', 'EUR')))
    expect(day?.state === 'known' ? day.events.map((event) => [event.value_id, event.name, clockOf(event.at)]) : day).toEqual([['1', 'CPI m/m', '16:00'], ['2', 'Retail Sales', '16:00']])
  })

  it('reads the release on the next broker day as that day’s, not this one’s', () => {
    const both = newsDays({ calendar: covering(release('1', '15:30')), currencies: new Set(['USD']), ignored: new Set(), days: [DAY, '2026-10-16'], offsetMinutes: 180, localIso: tehran })
    expect([newsOf(both[DAY] ?? { state: 'unknown' }).length, both['2026-10-16']]).toEqual([1, { state: 'known', events: [] }])
  })

  it('is unknown with no calendar, with no measured clock, and on a day the file does not cover whole', () => {
    expect(read(null)).toEqual({ state: 'unknown' })
    expect(read(covering(release('1', '15:30')), { offsetMinutes: null })).toEqual({ state: 'unknown' })
    // A 1.30 file written at 10:00 covers from 09:00: the morning is not in it, so the day is not known.
    expect(read({ from_unix: at('09:00'), to_unix: at('09:00') + 7 * 86_400, events: [release('1', '15:30')] })).toEqual({ state: 'unknown' })
    // A file whose range ends a second before the day does.
    expect(read({ from_unix: MIDNIGHT, to_unix: MIDNIGHT + 86_400 - 2, events: [] })).toEqual({ state: 'unknown' })
  })

  it('is known on a day covered exactly to its last second', () => {
    expect(read({ from_unix: MIDNIGHT, to_unix: MIDNIGHT + 86_400 - 1, events: [] })).toEqual({ state: 'known', events: [] })
  })

  // GREEN-4 (D-985). Red-proof, against this file alone: `isHigh` taken out of `newsOf` — a medium-only day was a news day.
  it('lists a medium release with its importance, but never counts it toward a news day; the news line names both', () => {
    const day = read(covering(release('1', '13:00', 'USD', 'ISM Services PMI', 'MEDIUM'), release('2', '15:30')))
    expect(day?.state === 'known' ? day.events.map((event) => [event.value_id, event.importance]) : null).toEqual([['1', 'MEDIUM'], ['2', 'HIGH']])
    expect(day === undefined ? null : [newsOf(day).map((event) => event.value_id), newsLineOf(day).map((event) => event.value_id)]).toEqual([['2'], ['1', '2']])
    const mediumOnly = read(covering(release('1', '13:00', 'USD', 'ISM Services PMI', 'MEDIUM')))
    expect(mediumOnly === undefined ? null : newsOf(mediumOnly)).toEqual([])
  })

  it('keeps a release he set aside listed but out of the news day', () => {
    const day = read(covering(release('1', '15:30'), release('2', '17:00')), { ignored: new Set(['1']) })
    expect(day === undefined ? null : newsOf(day).map((event) => event.value_id)).toEqual(['2'])
    expect(day?.state === 'known' ? day.events.map((event) => event.ignored) : null).toEqual([true, false])
  })

  it('keeps a US release at his 16:00 across the broker’s EU-DST change of 2026-10-25 (WRAP-3-LIVE item 2c)', () => {
    // 08:30 New York (still EDT both weeks) is 12:30 UTC and 16:00 Tehran. The broker's clock (FeneFX) moved from UTC+3
    // to UTC+2 on 10-25, so the file stamps it 15:30 before and 14:30 after — each read with that day's measured offset.
    const usAt = (day: string, brokerHhmm: string): CalendarEvent =>
      ({ ...release('1', '00:00'), at_unix: brokerMidnight(day) + Number(brokerHhmm.slice(0, 2)) * 3600 + Number(brokerHhmm.slice(3)) * 60 })
    const local = (day: string, brokerHhmm: string, offsetMinutes: number): string | null => {
      const coverage = { from_unix: brokerMidnight(day) - 86_400, to_unix: brokerMidnight(day) + 2 * 86_400, events: [usAt(day, brokerHhmm)] }
      const read = newsDays({ calendar: coverage, currencies: new Set(['USD']), ignored: new Set(), days: [day], offsetMinutes, localIso: tehran })[day]
      return read?.state === 'known' ? clockOf(read.events[0]?.at ?? '') : null
    }
    expect(local('2026-10-23', '15:30', 180)).toBe('16:00')
    expect(local('2026-10-27', '14:30', 120)).toBe('16:00')
  })

  it('names a release by its code when the terminal gave no ASCII name, and by its id when it gave neither', () => {
    const day = read(covering(release('1', '15:30', 'USD', ''), { ...release('2', '16:00', 'USD', ''), code: '' }))
    expect(day?.state === 'known' ? day.events.map((event) => event.name) : null).toEqual(['cpi-mm', 'release 2'])
  })
})
