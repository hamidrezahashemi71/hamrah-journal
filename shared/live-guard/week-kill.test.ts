import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../broker-day.ts'
import type { ClosedTrade } from './day-stop.ts'
import { brokerWeekStart, weekKilled, weekRHundredths } from './week-kill.ts'

/** SIZE-CEIL-1 (D-1252): one symbol's R since the broker's Monday, and when it stops the symbol. */
const closed = (symbol: string, r_hundredths: number | null): ClosedTrade => ({ symbol, direction: 'LONG', closed_broker_unix: 0, net_minor: 0, r_hundredths })

describe('the broker’s week', () => {
  it.each([
    ['a Monday’s first second', '2026-12-21', 0], ['a Monday’s last second', '2026-12-21', 86_399], ['a Saturday', '2026-12-26', 40_000], ['a Sunday’s last second', '2026-12-27', 86_399],
  ])('begins on Monday 2026-12-21 for %s', (_what, day, seconds) => {
    expect(brokerWeekStart(brokerMidnight(day) + seconds)).toBe(brokerMidnight('2026-12-21'))
  })

  it('begins again on the next Monday, and across a year’s end', () => {
    expect(brokerWeekStart(brokerMidnight('2026-12-28'))).toBe(brokerMidnight('2026-12-28'))
    expect(brokerWeekStart(brokerMidnight('2027-01-01'))).toBe(brokerMidnight('2026-12-28'))
  })
})

describe('the weekly kill', () => {
  it('sums one symbol’s R and never another’s', () => {
    const week = [closed('XAUUSD', -250), closed('US500', -300), closed('XAUUSD', 100)]
    expect(weekRHundredths(week, 'XAUUSD')).toBe(-150)
    expect(weekRHundredths(week, 'US500')).toBe(-300)
  })

  it('says nothing, not zero, where no trade has an R', () => {
    expect(weekRHundredths([closed('XAUUSD', null)], 'XAUUSD')).toBeNull()
    expect(weekRHundredths([], 'XAUUSD')).toBeNull()
  })

  it('stops at the figure and past it, not before, and never when it is off', () => {
    expect([-399, -400, -401].map((r) => weekKilled(r, 400))).toEqual([false, true, true])
    expect(weekKilled(400, 400)).toBe(false)
    expect(weekKilled(-900, null)).toBe(false)
    expect(weekKilled(null, 400)).toBe(false)
  })
})
