import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../broker-day.ts'
import type { NewsDayEvent } from '../news/news-days.ts'
import { brokerClockOf, newsWindowsOf } from './news-windows.ts'

const DAY = brokerMidnight('2026-11-09')
const at = (hh: number, mm: number): number => DAY + hh * 3600 + mm * 60
const event = (name: string, brokerUnix: number, ignored = false): NewsDayEvent => ({
  value_id: name, name, code: name, currency: 'USD', at_broker_unix: brokerUnix, at: '2026-11-09T16:00:00+03:30', ignored,
})

describe('the day’s ±15-minute windows', () => {
  it('is null — «نامعلوم» — when the calendar does not cover the day', () => {
    expect(newsWindowsOf({ state: 'unknown' })).toBeNull()
  })

  it('is empty on a known day with no release', () => {
    expect(newsWindowsOf({ state: 'known', events: [] })).toEqual([])
  })

  it('gives each release ±15 minutes on the broker clock, merges overlapping ones, and leaves out one set aside', () => {
    const windows = newsWindowsOf({ state: 'known', events: [
      event('CPI', at(15, 30)), event('Core CPI', at(15, 30)), event('Claims', at(15, 40)),
      event('Fed speech', at(18, 0), true), event('ISM', at(17, 0)),
    ] })
    expect(windows?.map((window) => [brokerClockOf(window.from_broker_unix), brokerClockOf(window.to_broker_unix), window.names])).toEqual([
      ['15:15', '15:55', ['CPI', 'Core CPI', 'Claims']],
      ['16:45', '17:15', ['ISM']],
    ])
  })

  it('keeps two windows apart that only touch at a minute’s gap', () => {
    const windows = newsWindowsOf({ state: 'known', events: [event('A', at(10, 0)), event('B', at(10, 31))] })
    expect(windows?.length).toBe(2)
    expect(newsWindowsOf({ state: 'known', events: [event('A', at(10, 0)), event('B', at(10, 30))] })?.length).toBe(1)
  })
})

describe('a broker clock', () => {
  it('reads the wall clock a broker time encodes', () => {
    expect([brokerClockOf(at(0, 0)), brokerClockOf(at(9, 30)), brokerClockOf(at(23, 59))]).toEqual(['00:00', '09:30', '23:59'])
  })
})
