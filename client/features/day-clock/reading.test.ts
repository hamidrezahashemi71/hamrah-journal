import { describe, expect, it } from 'vitest'

import type { BrokerClockNow } from '../../../shared/schemas/broker-clock-now.ts'
import { msToNextSecond } from '../../app/clock/useSecondNow.ts'
import { clockText, handsOf, readingOf, type ClockInHand, type Moment, type Reading } from './reading.ts'

/**
 * **What the day's clock shows** (CLOCK-1 C2, D-1167; the plan's §2.5 and §5.1). Every instant is written out as UTC by
 * hand — never built with the code under test — and his zone's offset is an argument, so the cases run in any zone.
 * Red-proofs, against this file alone: the offset's sign flipped; seconds kept on a played clock; the stale mark dropped.
 */
const ACCOUNT = '0f6f3c3e-1d1d-4c4c-9a9a-111111111111'
const OTHER = '0f6f3c3e-1d1d-4c4c-9a9a-222222222222'
const TEHRAN = 210 // minutes ahead of UTC — the test's own number, not the app's
const NOW = Date.UTC(2026, 10, 26, 8, 9, 37) // Thursday 2026-11-26 08:09:37 UTC

const at = (nowMs: number, localOffsetMinutes = TEHRAN): Moment => ({ nowMs, localOffsetMinutes })
const stored = (offset_minutes: number, measured_day: string, account_id = ACCOUNT): BrokerClockNow =>
  ({ account_id, state: 'stored', broker: 'Test Broker', offset_minutes, measured_day })
const inHand = (clock: BrokerClockNow | null | undefined, failed = false): ClockInHand => ({ clock, failed })
const read = (clock: BrokerClockNow | null | undefined, moment: Moment, failed = false): Reading => readingOf(ACCOUNT, inHand(clock, failed), moment, null)
const shown = (reading: Reading): string => (reading.shows === 'nothing' ? 'nothing' : `${reading.shows} ${clockText(reading.wall)}`)

describe('the broker’s clock, from the stored offset', () => {
  it('at +120 it is the broker’s 10:09:37, with his own 11:39:37 under it', () => {
    const reading = read(stored(120, '2026-11-26'), at(NOW))
    expect(shown(reading)).toBe('broker 10:09:37')
    expect(reading.shows === 'broker' && clockText(reading.local)).toBe('11:39:37')
    expect(reading).toMatchObject({ broker: 'Test Broker', offsetMinutes: 120, measuredDay: '2026-11-26', staleDay: null })
  })

  it('at −270 — a half hour, behind UTC — it is 03:39:37', () => {
    expect(shown(read(stored(-270, '2026-11-26'), at(NOW)))).toBe('broker 03:39:37')
  })

  it('names the broker’s day by the broker’s clock: 23:00 on the 26th there is his 00:30 on the 27th, and today’s row is not marked', () => {
    const reading = read(stored(120, '2026-11-26'), at(Date.UTC(2026, 10, 26, 21, 0, 0)))
    expect(shown(reading)).toBe('broker 23:00:00')
    expect(reading.shows === 'broker' && clockText(reading.local)).toBe('00:30:00')
    expect(reading.shows === 'broker' && reading.staleDay).toBeNull()
  })
})

describe('a stored offset that is not today’s is said on the face (data-integrity-reviewer’s MAJOR)', () => {
  const MONDAY = Date.UTC(2026, 10, 30, 5, 0, 0) // Monday 2026-11-30, 07:00 at +120

  it('a Friday row read on a Monday is marked with its day; Monday’s own is not', () => {
    expect(read(stored(120, '2026-11-27'), at(MONDAY))).toMatchObject({ shows: 'broker', staleDay: '2026-11-27' })
    expect(read(stored(120, '2026-11-30'), at(MONDAY))).toMatchObject({ shows: 'broker', staleDay: null })
  })

  it('yesterday’s row read at 00:30 broker is marked — the broker’s day turned, by the stored offset itself', () => {
    const reading = read(stored(120, '2026-11-26'), at(Date.UTC(2026, 10, 26, 22, 30, 0)))
    expect(shown(reading)).toBe('broker 00:30:00')
    expect(reading).toMatchObject({ staleDay: '2026-11-26' })
  })
})

describe('his own clock, labelled, where no broker clock can be read', () => {
  it.each([
    ['an unmeasured login', { account_id: ACCOUNT, state: 'unmeasured', broker: 'Test Broker' } as const],
    ['an account with no login', { account_id: ACCOUNT, state: 'no-login' } as const],
  ])('%s', (_name, clock) => {
    expect(shown(read(clock, at(NOW)))).toBe('local 11:39:37')
  })

  it('a failed read with nothing of this account in hand, and an answer whose clock did not parse', () => {
    expect(shown(read(undefined, at(NOW), true))).toBe('local 11:39:37')
    expect(shown(read(stored(120, '2026-11-26', OTHER), at(NOW), true))).toBe('local 11:39:37')
    expect(shown(read(null, at(NOW)))).toBe('local 11:39:37')
  })

  it('his zone is the argument: at +330 it is 13:39:37', () => {
    expect(shown(read({ account_id: ACCOUNT, state: 'no-login' }, at(NOW, 330)))).toBe('local 13:39:37')
  })
})

describe('nothing drawn — never a local flash before the broker’s time', () => {
  it('while nothing is in hand yet, and while the answer in hand is another account’s', () => {
    expect(read(undefined, at(NOW))).toEqual({ shows: 'nothing' })
    expect(read(stored(120, '2026-11-26', OTHER), at(NOW))).toEqual({ shows: 'nothing' })
  })

  it('this account’s answer stands over a later failed re-read', () => {
    expect(shown(read(stored(120, '2026-11-26'), at(NOW), true))).toBe('broker 10:09:37')
  })
})

describe('a played clock (the simulator) — decided by the page’s slot alone, never by the read', () => {
  // On the simulator's page `Date` is T − offset: the played 10:09 at +120, a whole minute.
  const PLAYED = Date.UTC(2026, 9, 21, 8, 9, 0)

  it('shows T to the minute, no seconds, whatever the read holds', () => {
    for (const clock of [undefined, stored(180, '2026-10-01'), { account_id: ACCOUNT, state: 'no-login' } as const]) {
      const reading = readingOf(ACCOUNT, inHand(clock), at(PLAYED + 37_000), { offsetMinutes: 120 })
      expect(shown(reading)).toBe('played 10:09')
      expect(reading.shows === 'played' && reading.wall.s).toBeNull()
      expect(reading.shows === 'played' && clockText(reading.local)).toBe('11:39')
    }
  })

  it('with no played offset known, nothing — never the stored path', () => {
    expect(readingOf(ACCOUNT, inHand(stored(120, '2026-10-21')), at(PLAYED), { offsetMinutes: null })).toEqual({ shows: 'nothing' })
  })
})

describe('the hands and the tick', () => {
  it('at 10:09:37 the hour hand is at 304.5°, the minute hand at 54°, the second hand at 222°', () => {
    expect(handsOf({ h: 10, m: 9, s: 37 })).toEqual({ hour: 304.5, minute: 54, second: 222 })
    expect(handsOf({ h: 0, m: 0, s: 0 })).toEqual({ hour: 0, minute: 0, second: 0 })
    expect(handsOf({ h: 23, m: 59, s: null })).toEqual({ hour: 359.5, minute: 354, second: null })
  })

  it('the next whole second is 1 ms away at 999 past, and a whole 1000 — never 0 — on a whole second', () => {
    expect(msToNextSecond(NOW + 999)).toBe(1)
    expect(msToNextSecond(NOW)).toBe(1000)
    expect(msToNextSecond(NOW + 250)).toBe(750)
  })
})
