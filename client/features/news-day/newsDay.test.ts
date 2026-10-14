import { describe, expect, it } from 'vitest'

import type { NewsDay, NewsDayEvent } from '../../../shared/news/news-days.ts'
import { laterToday, newsLines } from './newsDay.ts'

/** WRAP-2 item 2: the strip, the tooltip and the weight row read the day's releases on his clock. */
const DAY = '2026-10-15'
const release = (value_id: string, hhmm: string, over: Partial<NewsDayEvent> = {}): NewsDayEvent => ({
  value_id, name: 'CPI', code: 'cpi', currency: 'USD', ignored: false, at: `${DAY}T${hhmm}:00+03:30`,
  // The broker's clock is 30 minutes behind his.
  at_broker_unix: Date.parse(`${DAY}T${hhmm}:00Z`) / 1000 - 1_800, ...over,
})
const known = (...events: NewsDayEvent[]): NewsDay => ({ state: 'known', events })

describe('newsLines', () => {
  it('says each release at his time, the broker’s beside it, and flat or breakeven 15 minutes before', () => {
    expect(newsLines(known(release('1', '16:00')))).toEqual([{ name: 'CPI', currency: 'USD', local: '16:00', broker: '15:30', flatBy: '15:45' }])
  })

  it('crosses the hour and midnight backwards for the flat time', () => {
    expect(newsLines(known(release('1', '00:05'))).map((line) => line.flatBy)).toEqual(['23:50'])
  })

  it('leaves out a release he set aside, and says nothing for an unknown day', () => {
    expect(newsLines(known(release('1', '16:00', { ignored: true })))).toEqual([])
    expect(newsLines({ state: 'unknown' })).toEqual([])
    expect(newsLines(undefined)).toEqual([])
  })
})

describe('laterToday', () => {
  const at = (hhmm: string): number => Date.parse(`${DAY}T${hhmm}:00+03:30`)
  it('is the first release still ahead on his day', () => {
    const day = known(release('1', '10:00'), release('2', '16:00'), release('3', '18:00'))
    expect(laterToday(day, DAY, at('12:00'))).toBe('16:00')
    expect(laterToday(day, DAY, at('18:00'))).toBeNull()
  })
  it('is null on another day, an unknown day, or for a release he set aside', () => {
    expect(laterToday(known(release('1', '16:00')), '2026-10-16', at('12:00'))).toBeNull()
    expect(laterToday({ state: 'unknown' }, DAY, at('12:00'))).toBeNull()
    expect(laterToday(known(release('1', '16:00', { ignored: true })), DAY, at('12:00'))).toBeNull()
  })
})
