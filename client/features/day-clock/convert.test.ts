import { describe, expect, it } from 'vitest'

import type { BrokerClockNow } from '../../../shared/schemas/broker-clock-now.ts'
import { cleanTyped, convert, converterView, minutesOf, presentOf, shiftOf } from './convert.ts'
import { hhmm, readingOf, type Reading } from './reading.ts'

/**
 * **Local ⇄ broker, by the clock's own reading** (CLOCK-1 AMENDMENT A, D-1169). Every shift here is read off a reading
 * `readingOf` made — the one the face draws — so a converter with an offset of its own could not pass. Red-proofs, against
 * this file alone: the shift's sign flipped; the day step dropped; a guessed offset where none is known.
 */
const ACCOUNT = '0f6f3c3e-1d1d-4c4c-9a9a-111111111111'
const TEHRAN = 210 // his zone in these cases: the test's own number, not the app's
const NOW = Date.UTC(2026, 10, 26, 8, 9, 37) // his 11:39:37, the broker's 10:09:37 at +120
const stored = (offset_minutes: number, measured_day = '2026-11-26'): BrokerClockNow =>
  ({ account_id: ACCOUNT, state: 'stored', broker: 'Test Broker', offset_minutes, measured_day })
const readingAt = (clock: BrokerClockNow, localOffsetMinutes = TEHRAN, nowMs = NOW): Reading =>
  readingOf(ACCOUNT, { clock, failed: false }, { nowMs, localOffsetMinutes }, null)
const shiftAt = (clock: BrokerClockNow, localOffsetMinutes = TEHRAN): number | null => shiftOf(readingAt(clock, localOffsetMinutes), localOffsetMinutes)
const typedIn = (side: 'local' | 'broker', text: string, shift: number | null) => converterView({ side, text }, shift)

describe('the shift is the face’s own', () => {
  it('at +120 beside Tehran the broker is 90 minutes behind him; converting his present minute gives the face’s', () => {
    const reading = readingAt(stored(120))
    const shift = shiftOf(reading, TEHRAN)
    expect(shift).toBe(-90)
    if (reading.shows !== 'broker' || shift === null) throw new Error('the broker’s clock is drawn')
    expect(presentOf(reading)).toEqual({ local: '11:39', broker: '10:09' })
    expect(convert(11 * 60 + 39, 'local', shift)).toEqual({ time: hhmm(reading.wall), day: 0 })
  })

  it('in the simulator, the played day’s offset — whatever the journal stored', () => {
    const played = readingOf(ACCOUNT, { clock: stored(180, '2026-10-01'), failed: false }, { nowMs: Date.UTC(2026, 9, 21, 8, 9, 0), localOffsetMinutes: TEHRAN }, { offsetMinutes: 120 })
    expect(shiftOf(played, TEHRAN)).toBe(-90)
    expect(played.shows === 'played' && presentOf(played)).toEqual({ local: '11:39', broker: '10:09' })
  })
})

describe('across midnight, both ways', () => {
  it('his 00:30 is the broker’s 23:00 the day before; the broker’s 23:00 is his 00:30 the day after', () => {
    const shift = shiftAt(stored(120))
    expect(typedIn('local', '00:30', shift)).toEqual({ local: '00:30', broker: '23:00', day: { side: 'broker', step: -1 }, known: true })
    expect(typedIn('broker', '23:00', shift)).toEqual({ local: '00:30', broker: '23:00', day: { side: 'local', step: 1 }, known: true })
  })

  it('a broker ahead of him: in UTC beside +120, his 23:00 is the broker’s 01:00 the next day, and back', () => {
    const shift = shiftAt(stored(120), 0)
    expect(shift).toBe(120)
    expect(typedIn('local', '23:00', shift)).toEqual({ local: '23:00', broker: '01:00', day: { side: 'broker', step: 1 }, known: true })
    expect(typedIn('broker', '0100', shift)).toEqual({ local: '23:00', broker: '0100', day: { side: 'local', step: -1 }, known: true })
  })

  it('the same day says no day: his 23:30 is the broker’s 22:00', () => {
    expect(typedIn('local', '23:30', shiftAt(stored(120)))).toEqual({ local: '23:30', broker: '22:00', day: null, known: true })
  })

  it('a half hour behind UTC (−270) beside Tehran: his 07:00 is the broker’s 23:00 the day before', () => {
    expect(typedIn('local', '7:00', shiftAt(stored(-270)))).toEqual({ local: '7:00', broker: '23:00', day: { side: 'broker', step: -1 }, known: true })
  })
})

describe('across a stale offset — the stored offset is used, and the face says it is not today’s', () => {
  it('Friday’s +120 read on Monday converts by +120, and the reading carries Friday', () => {
    const reading = readingAt(stored(120, '2026-11-27'), TEHRAN, Date.UTC(2026, 10, 30, 5, 0, 0))
    expect(reading).toMatchObject({ shows: 'broker', staleDay: '2026-11-27' })
    expect(typedIn('local', '09:00', shiftOf(reading, TEHRAN))).toMatchObject({ broker: '07:30', known: true })
  })
})

describe('an unknown offset: the fields say so and convert nothing — never a guessed offset', () => {
  it.each([
    ['an unmeasured login', { account_id: ACCOUNT, state: 'unmeasured', broker: 'Test Broker' } as const],
    ['an account with no login', { account_id: ACCOUNT, state: 'no-login' } as const],
  ])('%s', (_name, clock) => {
    const shift = shiftOf(readingAt(clock), TEHRAN)
    expect(shift).toBeNull()
    expect(typedIn('local', '11:39', shift)).toEqual({ local: '11:39', broker: '', day: null, known: false })
    expect(typedIn('broker', '10:09', shift)).toEqual({ local: '', broker: '10:09', day: null, known: false })
    expect(converterView(null, shift)).toEqual({ local: '', broker: '', day: null, known: false })
  })

  it('a shift of a whole day or more is not believed', () => {
    expect(convert(600, 'local', 1440)).toBeNull()
    expect(convert(600, 'broker', -1500)).toBeNull()
    // Said, never a blank: the fields carry «not known» (the reviewer's NOTE 2).
    expect(typedIn('local', '10:00', 1440)).toEqual({ local: '10:00', broker: '', day: null, known: false })
    expect(converterView(null, -1500)).toEqual({ local: '', broker: '', day: null, known: false })
    expect(typedIn('local', '10:00', 1439)).toMatchObject({ broker: '09:59', day: { side: 'broker', step: 1 }, known: true })
  })
})

describe('what he types', () => {
  it('reads HH:MM, H:MM, HHMM and HMM; nothing half typed or out of the day', () => {
    expect(['10:09', '9:05', '1009', '905', '00:00', '23:59'].map(minutesOf)).toEqual([609, 545, 609, 545, 0, 1439])
    expect(['', '1', '10', '10:', '10:9', '24:00', '12:60', '123456'].map(minutesOf)).toEqual([null, null, null, null, null, null, null, null])
  })

  it('keeps digits and one colon, five at most; his Persian digits read as Latin', () => {
    expect(cleanTyped('۱۰:۰۹')).toBe('10:09')
    expect(cleanTyped('١٠٠٩')).toBe('1009')
    expect(cleanTyped('1a0:0:9x')).toBe('10:09')
    expect(cleanTyped('123456')).toBe('12345')
  })

  it('leaves the other field empty until his text reads as a time', () => {
    expect(typedIn('local', '11:3', -90)).toEqual({ local: '11:3', broker: '', day: null, known: true })
    expect(converterView(null, -90)).toEqual({ local: '', broker: '', day: null, known: true })
  })
})
