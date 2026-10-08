import { describe, expect, it } from 'vitest'

import { IsoInstantSchema } from '../../../shared/schemas/primitives.ts'
import {
  clockTime,
  clockTimeSeconds,
  composeOccurredAt,
  currentOffset,
  filedElsewhere,
  instantDateOf,
  normaliseTimeInput,
  offsetOf,
} from './time.ts'

describe('clockTimeSeconds (D-325)', () => {
  it.each([
    { at: '2026-10-06T14:06:04+03:30', shown: '14:06:04' },
    { at: '2026-10-06T14:06:11+03:30', shown: '14:06:11' },
    { at: '2026-10-06T13:36:04', shown: '13:36:04' }, // the broker's stamp: no offset
    { at: 'not a time', shown: '--:--:--' },
  ])('shows $at as $shown', ({ at, shown }) => {
    expect(clockTimeSeconds(at)).toBe(shown)
  })
})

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
 * How a card's instant survives being edited (D-044, D-049).
 *
 * `<input type="datetime-local">` has no offset in its value, so a save would either drop the
 * offset or re-derive it through `Date` — the exact re-rendering D-041 forbids. The instant is
 * reassembled instead, from its own calendar date, the clock digits, and the offset the card
 * already carried.
 *
 * **The first argument is the date of the instant, never the journal day.** `day` is which tab a
 * card is filed under and is not a parameter of this function at all — see D-049. `SPEC.md`
 * records deriving one of the two from the other as a defect class with three instances, so the
 * fourth is made unwritable here rather than guarded against.
 */
describe('composeOccurredAt', () => {
  it('edits an existing card’s clock digits, keeping its date and its offset', () => {
    expect(composeOccurredAt('2026-09-09', '01:05', '2026-09-09T23:30:00+03:30', TEHRAN_NOW)).toBe(
      '2026-09-09T01:05:00+03:30',
    )
  })

  it('moves only the date when only the date changes', () => {
    // The repair path: a card created on the wrong tab, having its instant corrected.
    expect(composeOccurredAt('2026-09-10', '23:30', '2026-09-09T23:30:45+03:30', TEHRAN_NOW)).toBe(
      '2026-09-10T23:30:45+03:30',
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
   * The New York close, which is what the whole `day`/`occurred_at` split exists for.
   *
   * An entry written at 00:15 about yesterday's close belongs on yesterday's tab, and it still
   * happened *after* yesterday's 23:30 card. Re-filing it must leave the moment alone — dating
   * the instant from the tab would move it to 00:15 yesterday, ahead of the card it followed, and
   * silently reorder the running balance printed beside both (D-026, SPEC.md §4). Found by
   * `data-integrity-reviewer` on day 7.
   *
   * Since D-049 this holds *structurally*: the caller passes the instant's own date, and the day
   * tab is not something this function can see. The test stays as the statement of intent.
   */
  it('does not move the instant when only the day tab changes', () => {
    const afterMidnight = '2026-09-10T00:15:33+03:30'
    const earlierCard = Date.parse('2026-09-09T23:30:00+03:30')

    // Re-filed onto the 9th's tab. The form still passes the instant's own date — the 10th.
    const composed = composeOccurredAt(
      instantDateOf(afterMidnight, '2026-09-09'),
      '00:15',
      afterMidnight,
      TEHRAN_NOW,
    )

    expect(composed).toBe(afterMidnight)
    expect(Date.parse(composed)).toBeGreaterThan(earlierCard)
  })

  /**
   * The D-044 guarantee, re-asserted under the new signature: reopening a card and saving it
   * without touching either date or clock returns the stored string unchanged, to the byte —
   * seconds, offset and all. This is what the form does on every body-only edit.
   */
  it('leaves an instant byte-identical when only the body was edited', () => {
    for (const stored of [
      '2026-09-09T23:30:45+03:30',
      '2026-09-09T20:00:00Z',
      '2026-09-09T16:00:00-04:00',
      '2026-09-10T00:15:33+03:30',
    ]) {
      const seeded = instantDateOf(stored, '1970-01-01')
      expect(composeOccurredAt(seeded, clockTime(stored), stored, TEHRAN_NOW)).toBe(stored)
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

describe('instantDateOf', () => {
  it.each([
    { at: '2026-09-09T23:30:00+03:30', date: '2026-09-09' },
    { at: '2026-09-10T00:15:33+03:30', date: '2026-09-10' },
    { at: '2026-09-09T20:00:00Z', date: '2026-09-09' },
    { at: '2026-09-09T23:30:00.250-04:00', date: '2026-09-09' },
  ])('reads $date off $at', ({ at, date }) => {
    expect(instantDateOf(at, '1970-01-01')).toBe(date)
  })

  /**
   * The date as *recorded*, not as `Date` would render it. These two strings are the same instant
   * on different calendar dates, and each card shows the date it was written on (D-041).
   */
  it('reads the date the string carries, not the one a conversion would produce', () => {
    expect(instantDateOf('2026-09-10T00:15:00+03:30', '1970-01-01')).toBe('2026-09-10')
    expect(instantDateOf('2026-09-09T20:45:00+00:00', '1970-01-01')).toBe('2026-09-09')
    expect(Date.parse('2026-09-10T00:15:00+03:30')).toBe(Date.parse('2026-09-09T20:45:00+00:00'))
  })

  it('falls back rather than returning nothing on something malformed', () => {
    expect(instantDateOf('nonsense', '2026-09-09')).toBe('2026-09-09')
    expect(instantDateOf('', '2026-09-09')).toBe('2026-09-09')
  })
})

/**
 * The time field's input normaliser (Part 2 §12).
 *
 * It exists because going 24-hour cost us `<input type="time">`, which was normalising a
 * single-digit hour for free. The thing to hold on to in these cases: **what it does not recognise
 * it leaves alone**, so that `composeOccurredAt` refuses it by name rather than this guessing.
 */
describe('normaliseTimeInput', () => {
  it.each([
    { typed: '09:30', as: '09:30' },
    { typed: '23:59', as: '23:59' },
    { typed: '00:00', as: '00:00' },
  ])('leaves $typed exactly as it is', ({ typed, as }) => {
    expect(normaliseTimeInput(typed)).toBe(as)
  })

  /** The stored second (D-044) must survive a pass through here untouched. */
  it('leaves an HH:MM:SS value alone, second included', () => {
    expect(normaliseTimeInput('23:30:45')).toBe('23:30:45')
  })

  it.each([
    { typed: '9:30', as: '09:30' },
    { typed: '0:05', as: '00:05' },
    { typed: '7:00', as: '07:00' },
  ])('pads the single-digit hour in $typed to $as', ({ typed, as }) => {
    expect(normaliseTimeInput(typed)).toBe(as)
  })

  it.each([
    { typed: '1430', as: '14:30' },
    { typed: '0930', as: '09:30' },
    { typed: '930', as: '09:30' },
    { typed: '005', as: '00:05' },
    { typed: '2359', as: '23:59' },
  ])('reads $typed as $as, so the colon need not be typed', ({ typed, as }) => {
    expect(normaliseTimeInput(typed)).toBe(as)
  })

  it('trims, because a pasted value often arrives with a space on it', () => {
    expect(normaliseTimeInput('  14:30  ')).toBe('14:30')
  })

  /**
   * The refusals, and they are the point of the function.
   *
   * `7:5` is the sharp one: it could be 07:05 or 07:50 and there is no way to tell. Choosing one
   * would write a time he did not mean, silently — which is the shape of D-026 and D-045 both. So
   * it comes back untouched and `composeOccurredAt` says what it got.
   */
  it.each(['7:5', '25:00', '24:00', '1299', '99:99', 'nonsense', '', '12:3', '143000'])(
    'hands %o back unchanged rather than guessing',
    (typed) => {
      expect(normaliseTimeInput(typed)).toBe(typed.trim())
    },
  )

  /** The contract that actually matters: whatever it does recognise, `composeOccurredAt` accepts. */
  it.each(['9:30', '1430', '930', '09:30', '005'])(
    'produces something composeOccurredAt accepts, from %o',
    (typed) => {
      const composed = composeOccurredAt(
        '2026-09-09',
        normaliseTimeInput(typed),
        undefined,
        TEHRAN_NOW,
      )
      expect(IsoInstantSchema.safeParse(composed).success).toBe(true)
    },
  )
})

/**
 * Whether a card is filed under a day other than the one it happened on.
 *
 * Not an error — the New York close is exactly this, and correct. It is the one case where the
 * row has to show the instant's date, because otherwise a card that sorts by a date nobody can
 * see is indistinguishable from one that is simply in the wrong place.
 */
describe('filedElsewhere', () => {
  it('is false when the tab and the instant agree', () => {
    expect(filedElsewhere('2026-09-09', '2026-09-09T23:30:00+03:30')).toBe(false)
  })

  it('is true for the New York close: filed yesterday, happened after midnight', () => {
    expect(filedElsewhere('2026-09-09', '2026-09-10T00:15:00+03:30')).toBe(true)
  })

  /**
   * Compares the recorded dates, never instants converted through `Date`. Two cards written the
   * same calendar day in different zones agree, however far apart the underlying instants are.
   */
  it('compares recorded dates, not converted ones', () => {
    expect(filedElsewhere('2026-09-09', '2026-09-09T23:30:00+03:30')).toBe(false)
    expect(filedElsewhere('2026-09-09', '2026-09-09T23:30:00-04:00')).toBe(false)
    expect(filedElsewhere('2026-09-09', '2026-09-09T00:15:00Z')).toBe(false)
  })

  it('does not call a malformed instant a disagreement', () => {
    // Nothing readable to disagree with; `clockTime` already shows '--:--' for these.
    expect(filedElsewhere('2026-09-09', 'nonsense')).toBe(false)
  })
})
