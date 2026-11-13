import { describe, expect, it } from 'vitest'

import type { NewsDay, NewsDayEvent } from '../../../shared/news/news-days.ts'
import { laterToday, newsLines, newsPlan } from './newsDay.ts'

/** WRAP-2 item 2: the strip, the tooltip and the weight row read the day's releases on his clock. */
const DAY = '2026-10-15'
const release = (value_id: string, hhmm: string, over: Partial<NewsDayEvent> = {}): NewsDayEvent => ({
  value_id, name: 'CPI', code: 'cpi', currency: 'USD', ignored: false, importance: 'HIGH', at: `${DAY}T${hhmm}:00+03:30`,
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

describe('newsPlan (BUG-1, D-568)', () => {
  const at = (hhmm: string, day = DAY): number => Date.parse(`${day}T${hhmm}:00+03:30`)
  const named = (value_id: string, name: string, hhmm: string): NewsDayEvent => release(value_id, hhmm, { name })
  const six = known(
    named('1', 'Retail Sales', '16:00'), named('2', 'Core Retail Sales', '16:00'), named('3', 'PPI', '16:00'),
    named('4', 'Philly Fed', '16:00'), named('5', 'Initial Jobless Claims', '16:00'), named('6', 'EIA Crude Oil Stocks Change', '18:30'),
  )

  it('is the next release in full, the other five behind the toggle, and the day grouped by minute in file order', () => {
    const plan = newsPlan(six, at('12:00'))
    expect(plan?.next).toEqual({ name: 'Retail Sales', currency: 'USD', local: '16:00', broker: '15:30', flatBy: '15:45', past: false })
    expect(plan?.others).toBe(5)
    const high = (name: string) => ({ name, importance: 'HIGH' })
    expect(plan?.groups).toEqual([
      { local: '16:00', items: ['Retail Sales', 'Core Retail Sales', 'PPI', 'Philly Fed', 'Initial Jobless Claims'].map(high), past: false },
      { local: '18:30', items: [high('EIA Crude Oil Stocks Change')], past: false },
    ])
  })

  it('counts a release at exactly now as under way: the next is the one after it, and its minute is muted', () => {
    const plan = newsPlan(six, at('16:00'))
    expect(plan?.next?.name).toBe('EIA Crude Oil Stocks Change')
    expect(plan?.others).toBe(5)
    expect(plan?.groups.map((group) => group.past)).toEqual([true, false])
  })

  it('once every release has passed is the last one, muted, with nothing to open', () => {
    expect(newsPlan(six, at('18:31'))).toEqual({
      next: { name: 'EIA Crude Oil Stocks Change', currency: 'USD', local: '18:30', broker: '18:00', flatBy: '18:15', past: true }, others: 0, groups: [],
      countdown: { state: 'window' },
    })
  })

  it('counts down to the next release in whole minutes, and says «in the window» for 15 minutes after one (WRAP-3-LIVE item 2)', () => {
    expect(newsPlan(six, at('15:52'))?.countdown).toEqual({ state: 'ahead', minutes: 8 })
    // 7 min 30 s ahead is said as 8: the minute it is in has not passed.
    expect(newsPlan(six, at('15:52') + 30_000)?.countdown).toEqual({ state: 'ahead', minutes: 8 })
    expect(newsPlan(six, at('16:00'))?.countdown).toEqual({ state: 'window' })
    expect(newsPlan(six, at('16:14'))?.countdown).toEqual({ state: 'window' })
    expect(newsPlan(six, at('16:15'))?.countdown).toEqual({ state: 'ahead', minutes: 135 })
    expect(newsPlan(six, at('18:45'))?.countdown).toBeNull()
  })

  it('has no toggle for one release, and is null for a day with none', () => {
    expect(newsPlan(known(release('1', '16:00')), at('12:00'))?.others).toBe(0)
    expect(newsPlan(known(), at('12:00'))).toBeNull()
    expect(newsPlan({ state: 'unknown' }, at('12:00'))).toBeNull()
    expect(newsPlan(undefined, at('12:00'))).toBeNull()
  })

  it('never merges the same HH:MM on two of his dates', () => {
    const next = '2026-10-16'
    const twoDates = known(release('1', '23:00'), release('2', '23:00', { at: `${next}T23:00:00+03:30` }))
    expect(newsPlan(twoDates, at('12:00'))?.groups.map((group) => group.items.length)).toEqual([1, 1])
  })
})

/**
 * **One mark per release, high in front** (UX-8 A7 in GREEN-4, the owner's plan-mode ruling; D-985). Red-proof, against
 * this file alone: `newsPlan` reading `newsOf` again — the medium releases were gone from the line.
 */
describe('newsPlan with medium releases (GREEN-4)', () => {
  const at = (hhmm: string): number => Date.parse(`${DAY}T${hhmm}:00+03:30`)
  const medium = (value_id: string, name: string, hhmm: string): NewsDayEvent => release(value_id, hhmm, { name, importance: 'MEDIUM' })
  const day = known(medium('1', 'ISM Services PMI', '13:00'), release('2', '16:00'), medium('3', 'Crude Oil Inventories', '17:00'))

  it('keeps the next high-impact release in front, with its flat-by, and counts and lists the medium ones behind the toggle', () => {
    const plan = newsPlan(day, at('12:00'))
    expect(plan?.next).toMatchObject({ name: 'CPI', local: '16:00', flatBy: '15:45', past: false })
    expect(plan?.others).toBe(2)
    expect(plan?.groups.map((group) => [group.local, group.items.map((item) => `${item.importance}:${item.name}`)])).toEqual([
      ['13:00', ['MEDIUM:ISM Services PMI']], ['16:00', ['HIGH:CPI']], ['17:00', ['MEDIUM:Crude Oil Inventories']],
    ])
  })

  it('counts down to the high release only: a medium one at now is no window', () => {
    expect(newsPlan(day, at('13:00'))?.countdown).toEqual({ state: 'ahead', minutes: 180 })
  })

  it('has no next on a day of medium releases only, and still lists them', () => {
    const plan = newsPlan(known(medium('1', 'ISM Services PMI', '13:00')), at('12:00'))
    expect([plan?.next, plan?.others, plan?.groups.length, plan?.countdown]).toEqual([null, 1, 1, null])
  })

  it('once every release has passed, high and medium, is the last high one, muted, with nothing to open', () => {
    expect(newsPlan(day, at('17:01'))).toMatchObject({ next: { name: 'CPI', past: true }, others: 0, groups: [] })
  })

  it('never makes a medium release a news line, nor the weight row’s «later today»', () => {
    expect(newsLines(known(medium('1', 'ISM Services PMI', '13:00')))).toEqual([])
    expect(laterToday(day, DAY, at('12:00'))).toBe('16:00')
    expect(laterToday(day, DAY, at('16:01'))).toBeNull()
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
