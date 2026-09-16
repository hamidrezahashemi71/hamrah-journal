import { afterAll, describe, expect, it } from 'vitest'

import { clockNow, clockNowOn, clockTime, composeOccurredAt, normaliseTimeInput } from './time.ts'

/**
 * **The Now button's one question** (14c, D-211): what the clock says, and whether saying it is honest.
 *
 * Driven through `process.env.TZ`, as `shared/time.test.ts` is, so the answers are checked in the zone the app is
 * used in rather than whichever one this machine sits in.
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

describe('clockNow', () => {
  it('is the local clock, as HH:MM, in the shape the time box already accepts', () => {
    inZone('Asia/Tehran', () => {
      const now = new Date('2026-09-16T14:07:42+03:30')
      expect(clockNow(now)).toBe('14:07')
      expect(normaliseTimeInput(clockNow(now)), 'normalising it changes nothing').toBe('14:07')
    })
  })

  it('is exactly what a new card opens with — one source of now, not two', () => {
    inZone('Asia/Tehran', () => {
      const now = new Date('2026-09-16T09:03:00+03:30')
      // The mount path before 14c was `clockTime(nowIsoWithOffset())`; `clockNow` is that expression, extracted.
      expect(clockNow(now)).toBe(clockTime('2026-09-16T09:03:00+03:30'))
    })
  })
})

describe('clockNowOn', () => {
  it('answers with the clock when the instant being written is dated today', () => {
    inZone('Asia/Tehran', () => {
      expect(clockNowOn('2026-09-16', undefined, new Date('2026-09-16T14:07:00+03:30'))).toBe('14:07')
    })
  })

  it('has no answer for an instant dated yesterday — today’s clock there is a fabricated moment', () => {
    inZone('Asia/Tehran', () => {
      expect(clockNowOn('2026-09-15', undefined, new Date('2026-09-16T14:07:00+03:30'))).toBeNull()
    })
  })

  it('has no answer for a date in the future either', () => {
    inZone('Asia/Tehran', () => {
      expect(clockNowOn('2026-09-17', undefined, new Date('2026-09-16T14:07:00+03:30'))).toBeNull()
    })
  })

  /**
   * The zone the app is used in, at the hour D-024 was about: 00:20 in Tehran is still the 15th in UTC. Today is the
   * 16th, so a form on the 16th's tab syncs, and one on the 15th's does not.
   */
  it('dates "today" by the local clock just after midnight in Tehran, never by UTC', () => {
    inZone('Asia/Tehran', () => {
      const afterMidnight = new Date('2026-09-16T00:20:00+03:30')
      expect(clockNowOn('2026-09-16', undefined, afterMidnight)).toBe('00:20')
      expect(clockNowOn('2026-09-15', undefined, afterMidnight)).toBeNull()
    })
  })

  it('answers on an edit whose card was written under this machine’s offset', () => {
    inZone('Asia/Tehran', () => {
      expect(clockNowOn('2026-09-16', '2026-09-16T09:00:00+03:30', new Date('2026-09-16T11:00:00+03:30'))).toBe('11:00')
    })
  })

  /**
   * `data-integrity-reviewer`'s finding (14c): an edit keeps the offset the card was written with, so this machine's
   * digits on a `-04:00` card would save `11:00-04:00` — seven and a half hours from the real now. No answer, then.
   */
  it('has no answer on an edit whose card carries another offset', () => {
    inZone('Asia/Tehran', () => {
      const now = new Date('2026-09-16T11:00:00+03:30')
      expect(clockNowOn('2026-09-16', '2026-09-16T09:00:00-04:00', now)).toBeNull()
      expect(clockNowOn('2026-09-16', '2026-09-16T09:00:00+00:00', now)).toBeNull()
    })
  })

  it('what it answers, saved through the edit path, is this machine’s real now', () => {
    inZone('Asia/Tehran', () => {
      const now = new Date('2026-09-16T11:07:00+03:30')
      const previous = '2026-09-16T09:00:42+03:30'
      const synced = clockNowOn('2026-09-16', previous, now)
      expect(synced).toBe('11:07')
      const saved = composeOccurredAt('2026-09-16', synced ?? '', previous, now)
      expect(new Date(saved).getTime(), 'the saved instant is the moment of the press, to the minute').toBe(now.getTime())
    })
  })
})
