import { describe, expect, it } from 'vitest'

import { IsoInstantSchema } from '../../../shared/schemas/primitives.ts'
import { clockTime, composeOccurredAt, currentOffset, offsetOf } from './time.ts'

describe('clockTime', () => {
  it.each([
    { at: '2026-09-09T23:30:00+03:30', shown: '23:30' },
    { at: '2026-09-10T00:05:00+03:30', shown: '00:05' },
    { at: '2026-09-09T09:00:00+03:30', shown: '09:00' },
    { at: '2026-09-09T20:00:00Z', shown: '20:00' },
    { at: '2026-09-09T16:00:00-04:00', shown: '16:00' },
    { at: '2026-09-09T23:30:00.250+03:30', shown: '23:30' },
  ])('shows $at as $shown', ({ at, shown }) => {
    expect(clockTime(at)).toBe(shown)
  })

  /**
   * The whole reason this does not go through `Date`. These two strings are the SAME instant,
   * but they record two different local moments — and a journal shows the one that was written,
   * not the one the reader's machine would convert it to.
   */
  it('shows the moment as written, not as the reader’s timezone would convert it', () => {
    const tehran = '2026-09-09T23:30:00+03:30'
    const utc = '2026-09-09T20:00:00+00:00'

    expect(Date.parse(tehran)).toBe(Date.parse(utc)) // the same instant
    expect(clockTime(tehran)).toBe('23:30')
    expect(clockTime(utc)).toBe('20:00')
  })

  it('degrades to a placeholder rather than throwing on something malformed', () => {
    expect(clockTime('nonsense')).toBe('--:--')
    expect(clockTime('')).toBe('--:--')
  })
})

/** A fixed machine clock, so the fallback paths below assert an exact string. */
const TEHRAN_NOW = new Date('2026-09-10T12:00:00+03:30')

describe('offsetOf', () => {
  it.each([
    { at: '2026-09-09T23:30:00+03:30', offset: '+03:30' },
    { at: '2026-09-09T16:00:00-04:00', offset: '-04:00' },
    { at: '2026-09-09T20:00:00+00:00', offset: '+00:00' },
    { at: '2026-09-09T23:30:00.250+03:30', offset: '+03:30' },
  ])('reads $offset off $at', ({ at, offset }) => {
    expect(offsetOf(at, TEHRAN_NOW)).toBe(offset)
  })

  /**
   * `Z` is kept as `Z` rather than rewritten to `+00:00`. Both are the same offset, but a card
   * that comes back with its text altered on a save that changed nothing else is a diff nobody
   * asked for.
   */
  it('keeps a Z as a Z', () => {
    expect(offsetOf('2026-09-09T20:00:00Z', TEHRAN_NOW)).toBe('Z')
  })

  /**
   * The important failure: falling back to the machine's own offset, never to nothing. A naive
   * instant is unrecoverable (`IsoInstantSchema` rejects it, and rightly) — see D-041.
   */
  it('falls back to the machine’s offset when the string carries none', () => {
    expect(offsetOf('2026-09-09T23:30:00', TEHRAN_NOW)).toBe(currentOffset(TEHRAN_NOW))
    expect(offsetOf('nonsense', TEHRAN_NOW)).toBe(currentOffset(TEHRAN_NOW))
    expect(offsetOf('', TEHRAN_NOW)).toBe(currentOffset(TEHRAN_NOW))
  })
})

describe('currentOffset', () => {
  it('is the shape an ISO offset has, whatever zone this test runs in', () => {
    expect(currentOffset(TEHRAN_NOW)).toMatch(/^[+-]\d{2}:\d{2}$/)
  })
})

/**
 * How a card's instant survives being edited (D-044).
 *
 * `<input type="datetime-local">` has no offset in its value, so a save would either drop the
 * offset or re-derive it through `Date` — the exact re-rendering D-041 forbids. The instant is
 * reassembled instead, from the day tab's date, the clock digits, and the offset the card
 * already carried.
 */
describe('composeOccurredAt', () => {
  it('edits an existing card’s clock digits, keeping its date and its offset', () => {
    expect(composeOccurredAt('2026-09-09', '01:05', '2026-09-09T23:30:00+03:30', TEHRAN_NOW)).toBe(
      '2026-09-09T01:05:00+03:30',
    )
  })

  it('dates a new card’s instant by the day tab it is written in', () => {
    // Back-filling the 5th on the 10th: the card is about the 5th, so that is when it happened.
    expect(composeOccurredAt('2026-09-05', '14:30', undefined, TEHRAN_NOW)).toBe(
      `2026-09-05T14:30:00${currentOffset(TEHRAN_NOW)}`,
    )
  })

  it('uses the machine’s offset for a new card, and produces a valid instant', () => {
    const composed = composeOccurredAt('2026-09-10', '01:05', undefined, TEHRAN_NOW)
    expect(composed).toBe(`2026-09-10T01:05:00${currentOffset(TEHRAN_NOW)}`)
    expect(IsoInstantSchema.safeParse(composed).success).toBe(true)
  })

  it('keeps the offset of a card written elsewhere, rather than re-stamping it with this one', () => {
    expect(composeOccurredAt('2026-09-09', '16:00', '2026-09-09T16:00:00-04:00', TEHRAN_NOW)).toBe(
      '2026-09-09T16:00:00-04:00',
    )
  })

  /**
   * The one that matters for ordering (D-026). A card stored at :45 seconds, edited without its
   * clock digits being touched, must come back at :45 — recomposing it to :00 moves the instant
   * backwards and can silently reorder it past a card it used to follow.
   */
  it('does not move the instant when the clock digits were not touched', () => {
    const stored = '2026-09-09T23:30:45+03:30'
    expect(composeOccurredAt('2026-09-09', '23:30', stored, TEHRAN_NOW)).toBe(stored)
  })

  it('starts a fresh minute at :00 once the clock digits do change', () => {
    expect(composeOccurredAt('2026-09-09', '23:31', '2026-09-09T23:30:45+03:30', TEHRAN_NOW)).toBe(
      '2026-09-09T23:31:00+03:30',
    )
  })

  /**
   * `day` is which tab a card is filed under; `occurred_at` is when it happened. Re-filing a card
   * must not restate the second — which is what the whole New York close case turns on.
   *
   * An entry written at 00:15 about yesterday's close belongs on yesterday's tab, and it still
   * happened *after* yesterday's 23:30 card. Dating the instant from the tab would move it to
   * 00:15 yesterday, ahead of the card it followed, and silently reorder the running balance
   * printed beside both (D-026, SPEC.md §4). Found by `data-integrity-reviewer` on day 7.
   */
  it('does not move the instant when only the day tab changes', () => {
    const afterMidnight = '2026-09-10T00:15:33+03:30'
    const earlierCard = Date.parse('2026-09-09T23:30:00+03:30')

    // Re-filed from the 10th onto the 9th's tab. The moment is untouched, to the second.
    const composed = composeOccurredAt('2026-09-09', '00:15', afterMidnight, TEHRAN_NOW)
    expect(composed).toBe(afterMidnight)
    expect(Date.parse(composed)).toBeGreaterThan(earlierCard)
  })

  it('leaves an instant byte-identical when only the body was edited', () => {
    for (const stored of [
      '2026-09-09T23:30:45+03:30',
      '2026-09-09T20:00:00Z',
      '2026-09-09T16:00:00-04:00',
    ]) {
      expect(composeOccurredAt('2026-09-09', clockTime(stored), stored, TEHRAN_NOW)).toBe(stored)
    }
  })

  it('takes seconds from the field when the field supplies them', () => {
    expect(composeOccurredAt('2026-09-09', '23:30:07', '2026-09-09T23:30:45+03:30', TEHRAN_NOW)).toBe(
      '2026-09-09T23:30:07+03:30',
    )
  })

  it('round-trips through clockTime', () => {
    const composed = composeOccurredAt('2026-09-09', '00:05', '2026-09-09T23:30:00+03:30', TEHRAN_NOW)
    expect(clockTime(composed)).toBe('00:05')
  })

  /**
   * An empty or malformed time refuses loudly. The field is `required`, so this is unreachable
   * through the UI — but the alternative to throwing is filing the card at midnight on a day the
   * user never chose, which is a wrong number written silently.
   */
  it.each(['', '  ', '7:5', 'nonsense', '25:00'])('refuses %o rather than guessing', (time) => {
    expect(() => composeOccurredAt('2026-09-09', time, undefined, TEHRAN_NOW)).toThrow(/HH:MM/)
  })
})
