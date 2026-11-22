import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../broker-day.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { outcomesDue, provenDays, unwalkable } from './outcome-days.ts'
import { SIGNAL1_PYRAMID } from './params.ts'

/** The daily outcomes pass's judgements (SIG-HIST-1, D-1073). Broker clock: 2026-11-21 is a Saturday. */
const at = (day: string, hhmm: string): number => brokerMidnight(day) + Number(hhmm.slice(0, 2)) * 3600 + Number(hhmm.slice(3, 5)) * 60
const bar = (time: number): OhlcBar => ({ time, open: 1, high: 2, low: 1, close: 1 })
const XAUUSD = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

describe('when the daily pass looks — the weekly run\'s window, never in a day\'s first hour', () => {
  it.each([
    ['Saturday 00:59', at('2026-11-21', '00:59'), false],
    ['Saturday 01:00', at('2026-11-21', '01:00'), true],
    ['Sunday 00:30 — the hour into Sunday too', at('2026-11-22', '00:30'), false],
    ['Sunday 22:00', at('2026-11-22', '22:00'), true],
    ['Monday 00:59', at('2026-11-23', '00:59'), false],
    ['Monday 01:00', at('2026-11-23', '01:00'), true],
    ['Monday 09:29', at('2026-11-23', '09:29'), true],
    ['Monday 09:30 — his session', at('2026-11-23', '09:30'), false],
    ['Tuesday 18:00', at('2026-11-24', '18:00'), false],
  ])('%s: %s', (_, brokerNow, due) => {
    expect(outcomesDue(brokerNow)).toBe(due)
  })
})

describe('a day is judged only when the bars prove it over', () => {
  it('by a bar at or after 23:50, or a bar of a later day — never by the clock', () => {
    const bars = [
      bar(at('2026-11-16', '10:00')), bar(at('2026-11-16', '23:50')), // its end minute: proven
      bar(at('2026-11-17', '10:00')), bar(at('2026-11-17', '23:49')), // one minute short — proven by the 18th's bar
      bar(at('2026-11-18', '10:00')), bar(at('2026-11-18', '20:45')), // an early close, the last bar read: not proven
    ]
    expect([...provenDays(bars)]).toEqual(['2026-11-16', '2026-11-17'])
  })

  it('the bound moved one minute changes the answer (R4\'s red-proof): 23:49 alone proves nothing', () => {
    expect([...provenDays([bar(at('2026-11-18', '23:49'))])]).toEqual([])
    expect([...provenDays([bar(at('2026-11-18', '23:50'))])]).toEqual(['2026-11-18'])
  })
})

describe('a signal the rule can never walk is known from the records', () => {
  const signal = { e1_scaled: 400_065, sl_scaled: 399_847, price_scale: 100 }

  it('walkable: the account\'s instrument at its scale, leg 1 above the minimum lot', () => {
    expect(unwalkable(signal, XAUUSD)).toBeNull()
  })

  it.each([
    ['no instrument', signal, null, 'NO_INSTRUMENT'],
    ['another scale', { ...signal, price_scale: 1000 }, XAUUSD, 'OTHER_SCALE'],
    // 1 % of 10 000.00 over a 100.01 risk at 100.00 a lot is 0.0099… lot: below 0.01.
    ['a stop too far for 0.01 lot', { ...signal, sl_scaled: signal.e1_scaled - 10_001 }, XAUUSD, 'NO_SIZE'],
  ] as const)('%s', (_, one, instrument, why) => {
    expect(unwalkable(one, instrument)).toBe(why)
  })

  it('at exactly the minimum lot it is walkable — the rule\'s own `candidateLots`, at the fixed opening balance', () => {
    expect(unwalkable({ ...signal, sl_scaled: signal.e1_scaled - 10_000 }, XAUUSD)).toBeNull()
    expect(SIGNAL1_PYRAMID.startBalanceMinor).toBe(1_000_000)
  })
})
