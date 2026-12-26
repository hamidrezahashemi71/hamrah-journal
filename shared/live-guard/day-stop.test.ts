import { describe, expect, it } from 'vitest'

import { dayStopOf, type ClosedTrade } from './day-stop.ts'

/** SIZE-CEIL-1 (D-1252): the day's losing events, as `risk_state.py`'s `day_stop` counts them. Times are seconds of one day. */
const loss = (closed_broker_unix: number, more: Partial<ClosedTrade> = {}): ClosedTrade =>
  ({ symbol: 'XAUUSD', direction: 'SHORT', closed_broker_unix, net_minor: -2_000, r_hundredths: -20, ...more })
const RULE = { losses: 2, groupSeconds: 60 }

describe('the day stop', () => {
  it('counts two losses of one symbol and side within the seconds once, and names what they came to', () => {
    expect(dayStopOf([loss(1_000), loss(1_040, { net_minor: -3_000 })], RULE)).toEqual({
      events: [{ symbol: 'XAUUSD', direction: 'SHORT', first_broker_unix: 1_000, last_broker_unix: 1_040, net_minor: -5_000, trades: 2 }], ended_broker_unix: null,
    })
  })

  it('ends the day at the first close of the last event', () => {
    expect(dayStopOf([loss(1_000), loss(1_040), loss(5_000), loss(5_030)], RULE)).toMatchObject({ events: [{ trades: 2 }, { trades: 2 }], ended_broker_unix: 5_000 })
  })

  it('counts opposite sides, and two symbols, apart however close', () => {
    expect(dayStopOf([loss(1_000), loss(1_040, { direction: 'LONG' })], RULE).ended_broker_unix).toBe(1_040)
    expect(dayStopOf([loss(1_000), loss(1_000, { symbol: 'US500' })], RULE).ended_broker_unix).toBe(1_000)
  })

  it('takes the sixtieth second in and leaves the sixty-first out, from the event’s last close', () => {
    expect(dayStopOf([loss(1_000), loss(1_060)], RULE).events).toHaveLength(1)
    expect(dayStopOf([loss(1_000), loss(1_061)], RULE).events).toHaveLength(2)
    expect(dayStopOf([loss(1_000), loss(1_050), loss(1_100)], RULE).events).toHaveLength(1)
  })

  it('joins the latest event only: a loss between two halves parts them', () => {
    expect(dayStopOf([loss(1_000), loss(1_010, { symbol: 'US500' }), loss(1_020)], RULE).events).toHaveLength(3)
  })

  // data-integrity-reviewer's M4 on 0097: 0 is "never", so two closes of one second are two.
  it('never groups at 0 seconds, one second’s two closes included', () => {
    expect(dayStopOf([loss(1_000), loss(1_000)], { losses: 2, groupSeconds: 0 })).toMatchObject({ events: [{ trades: 1 }, { trades: 1 }], ended_broker_unix: 1_000 })
  })

  it('counts no win and no trade that came to nothing, reads closes in time’s order, and never ends a day with the rule off', () => {
    const day = [loss(9_000), loss(1_000), loss(2_000, { net_minor: 500 }), loss(3_000, { net_minor: 0 })]
    expect(dayStopOf(day, RULE)).toMatchObject({ events: [{ first_broker_unix: 1_000 }, { first_broker_unix: 9_000 }], ended_broker_unix: 9_000 })
    expect(dayStopOf(day, { ...RULE, losses: null })).toMatchObject({ events: [{}, {}], ended_broker_unix: null })
    expect(dayStopOf([], RULE)).toEqual({ events: [], ended_broker_unix: null })
  })
})
