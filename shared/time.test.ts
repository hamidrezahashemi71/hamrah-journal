import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { localDay, nowIsoWithOffset } from './time.ts'

/**
 * The journal day is a LOCAL calendar date, from the user's own clock (SPEC.md §3).
 *
 * These tests drive `process.env.TZ`, which Node honours for subsequent `Date` operations, so
 * the behaviour is checked in real zones rather than only in whichever one this machine sits in.
 */
const originalTz = process.env.TZ

function inZone(tz: string, run: () => void): void {
  process.env.TZ = tz
  try {
    run()
  } finally {
    process.env.TZ = originalTz
  }
}

afterAll(() => {
  process.env.TZ = originalTz
})

describe('localDay', () => {
  /**
   * The bug this function exists to prevent, in the zone the app is actually used in.
   *
   * Tehran is UTC+3:30 — *ahead* of UTC — so the UTC date is the same or EARLIER, never later.
   * The entry that lands on the wrong tab is therefore the one written after midnight, which is
   * exactly when someone journals the New York close.
   */
  it('files a 01:00 Tehran entry under today, where the UTC date would say yesterday', () => {
    inZone('Asia/Tehran', () => {
      const afterMidnight = new Date('2026-09-10T01:00:00+03:30')

      expect(localDay(afterMidnight)).toBe('2026-09-10')
      // eslint-disable-next-line no-restricted-syntax -- showing the banned expression IS this test
      expect(afterMidnight.toISOString().slice(0, 10)).toBe('2026-09-09') // the bug, demonstrated
    })
  })

  it('agrees with the UTC date for a 23:30 Tehran entry — the evening is not where it breaks', () => {
    inZone('Asia/Tehran', () => {
      const evening = new Date('2026-09-09T23:30:00+03:30')

      expect(localDay(evening)).toBe('2026-09-09')
      // eslint-disable-next-line no-restricted-syntax -- showing the banned expression IS this test
      expect(evening.toISOString().slice(0, 10)).toBe('2026-09-09')
    })
  })

  it.each([
    // Kiritimati is UTC+14: its local day can be a full day ahead of the UTC date.
    { tz: 'Pacific/Kiritimati', instant: '2026-09-10T10:00:00+14:00', expected: '2026-09-10' },
    // Midway is UTC-11: a zone *behind* UTC breaks in the other direction, in the evening.
    { tz: 'Pacific/Midway', instant: '2026-09-09T20:00:00-11:00', expected: '2026-09-09' },
    { tz: 'UTC', instant: '2026-09-09T23:30:00Z', expected: '2026-09-09' },
    { tz: 'Asia/Tehran', instant: '2026-01-01T00:30:00+03:30', expected: '2026-01-01' },
  ])('is the local date in $tz', ({ tz, instant, expected }) => {
    inZone(tz, () => {
      expect(localDay(new Date(instant))).toBe(expected)
    })
  })

  it('zero-pads, so the result always satisfies the day CHECK constraint', () => {
    inZone('Asia/Tehran', () => {
      expect(localDay(new Date('2026-01-05T12:00:00+03:30'))).toBe('2026-01-05')
      expect(localDay(new Date('2026-11-30T12:00:00+03:30'))).toMatch(
        /^\d{4}-\d{2}-\d{2}$/,
      )
    })
  })
})

describe('nowIsoWithOffset', () => {
  it('keeps the local offset, so the original local moment stays recoverable', () => {
    inZone('Asia/Tehran', () => {
      expect(nowIsoWithOffset(new Date('2026-09-09T23:30:00+03:30'))).toBe(
        '2026-09-09T23:30:00+03:30',
      )
    })
  })

  it('renders a negative offset correctly', () => {
    inZone('America/New_York', () => {
      // 2026-09-09 is inside US daylight time, so New York is UTC-4.
      expect(nowIsoWithOffset(new Date('2026-09-09T16:00:00-04:00'))).toBe(
        '2026-09-09T16:00:00-04:00',
      )
    })
  })

  it('renders UTC as +00:00 rather than Z, so every stored instant reads the same way', () => {
    inZone('UTC', () => {
      expect(nowIsoWithOffset(new Date('2026-09-09T23:30:00Z'))).toBe('2026-09-09T23:30:00+00:00')
    })
  })

  it('produces something the shared IsoInstant schema accepts', async () => {
    const { IsoInstantSchema } = await import('./schemas/primitives.ts')
    inZone('Asia/Tehran', () => {
      for (const instant of ['2026-09-09T23:30:00+03:30', '2026-01-01T00:00:00+03:30']) {
        expect(IsoInstantSchema.safeParse(nowIsoWithOffset(new Date(instant))).success).toBe(true)
      }
    })
  })

  it('agrees with localDay on which day it is', () => {
    inZone('Asia/Tehran', () => {
      const afterMidnight = new Date('2026-09-10T01:00:00+03:30')
      expect(nowIsoWithOffset(afterMidnight).startsWith(localDay(afterMidnight))).toBe(true)
    })
  })
})

describe('the two together, at the moment a card is created', () => {
  beforeEach(() => {
    process.env.TZ = 'Asia/Tehran'
  })

  it('stamp a 00:05 card with the day the user believes it is', () => {
    const justAfterMidnight = new Date('2026-09-10T00:05:00+03:30')

    expect(localDay(justAfterMidnight)).toBe('2026-09-10')
    expect(nowIsoWithOffset(justAfterMidnight)).toBe('2026-09-10T00:05:00+03:30')
  })
})
