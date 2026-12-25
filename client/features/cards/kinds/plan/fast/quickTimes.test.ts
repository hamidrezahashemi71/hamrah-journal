import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../../../../../../shared/broker-day.ts'
import { dayEndOf } from '../../../../../../shared/executor/day-gates.ts'
import type { BrokerClockNow } from '../../../../../../shared/schemas/broker-clock-now.ts'
import { brokerNowOf, quickTimes } from './quickTimes.ts'

/**
 * **The quick expiry times** (FAST-PLAN-1 slide 8, D-1230): what a tile stands for, and when there is none.
 *
 * Red-proofs, this file alone: a time past the broker's midnight; one in the day's last quarter hour; an offset measured on
 * another day; rounded down, so half an hour is less than one; the journal's stored offset on the simulator's page.
 */
const DAY = '2026-12-18'
const at = (hour: number, minute: number, second = 0): number => brokerMidnight(DAY) + hour * 3600 + minute * 60 + second
const clocks = (now: number): readonly string[] => quickTimes(now).map(({ clock }) => clock)

describe('the quick times', () => {
  it('are half an hour, one, two and four hours on, rounded up to five minutes', () => {
    expect(clocks(at(14, 0))).toEqual(['14:30', '15:00', '16:00', '18:00'])
    expect(clocks(at(14, 1, 10))).toEqual(['14:35', '15:05', '16:05', '18:05'])
    expect(quickTimes(at(14, 0)).map(({ seconds }) => seconds)).toEqual([1800, 3600, 7200, 14_400])
  })

  it('stop at the day’s last sendable minute, and never cross the broker’s midnight', () => {
    expect(clocks(at(21, 45))).toEqual(['22:15', '22:45', '23:45'])
    expect(clocks(at(21, 46))).toEqual(['22:20', '22:50'])
    expect(clocks(at(23, 20))).toEqual([])
  })

  it('end where the send’s own ceiling does, at every minute of the day', () => {
    for (let now = at(0, 0); now < at(24, 0); now += 60) {
      const end = dayEndOf(now)
      const offered = quickTimes(now)
      const first = Math.ceil((now + 1800) / 300) * 300
      expect(offered.length > 0, String(now)).toBe(end !== null && first <= end)
    }
  })
})

describe('the broker’s now', () => {
  const now = new Date(at(12, 0) * 1000)
  const REAL = { on: false, offset: null }
  const stored = (measured_day: string, offset_minutes = 120): BrokerClockNow => ({ account_id: '00000000-0000-4000-8000-000000000002', state: 'stored', broker: 'b', offset_minutes, measured_day })

  it('is the clock measured today, moved by its offset', () => {
    expect(brokerNowOf(now, stored(DAY), REAL)).toBe(at(14, 0))
  })

  it('is not known from another day’s measurement, nor from none', () => {
    expect(brokerNowOf(now, stored('2026-12-17'), REAL)).toBeNull()
    expect(brokerNowOf(now, { account_id: '00000000-0000-4000-8000-000000000002', state: 'no-login' }, REAL)).toBeNull()
    expect(brokerNowOf(now, null, REAL)).toBeNull()
  })

  it('is the played clock’s own in the simulator, whatever the journal has stored', () => {
    expect(brokerNowOf(now, stored(DAY), { on: true, offset: 180 })).toBe(at(15, 0))
    expect(brokerNowOf(now, stored(DAY), { on: true, offset: null })).toBeNull()
  })
})
