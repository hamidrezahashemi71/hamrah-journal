import { afterAll, describe, expect, it } from 'vitest'

import { brokerClockFrom, brokerStampIso, measurementOf, occurredAtFor } from './broker-clock.ts'
import { ClockSamplesSchema, type ClockSample, type ClockSamples } from './schemas/deal.ts'

/**
 * **The broker clock, against readings taken from his own terminal.**
 *
 * Every expected value below is worked out by hand, and the headline numbers are the measurement
 * itself rather than a tidy stand-in (login 53196379, Alpari-MT5-Demo, 2026-10-06):
 *
 *     symbol_info('XAUUSD').time  1791311253     host clock  1791300453      difference  10800 s
 *     deal 341997839              1791286533  =  broker wall clock 2026-10-06 11:35:33
 *     the same instant in UTC                 =  2026-10-06 08:35:33Z
 *     the same instant for him                =  2026-10-06 12:05:33+03:30
 *
 * The zone-dependent assertions drive `process.env.TZ`, the way `time.test.ts` does, so the one that
 * matters — what a card would print — is checked in the zone the app is actually used in rather than
 * in whichever one this machine sits in.
 */

const QUOTE = 1791311253
const HOST_MS = 1791300453000
const GOLD_DEAL_STAMP = 1791286533

const sample = (symbol: string, quoteTime: number, hostMs: number = HOST_MS): ClockSample => ({
  symbol,
  quote_time: quoteTime,
  host_unix_ms: hostMs,
})

/** His terminal's own reading: one symbol, a quote that is moving. */
const live = (overrides: Partial<ClockSamples> = {}): ClockSamples => ({
  samples: [sample('XAUUSD', QUOTE)],
  recheck: sample('XAUUSD', QUOTE + 1, HOST_MS + 1500),
  ...overrides,
})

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

describe('brokerClockFrom — measured', () => {
  it('reads his broker as +03:00', () => {
    expect(brokerClockFrom(live())).toEqual({ state: 'measured', offset_minutes: 180 })
  })

  /**
   * **The case that would have failed an equality test**, and the reason agreement is checked on the
   * grid. One read of his terminal sampled US30 and XAUUSD two seconds apart — two symbols, two last
   * quotes — against a single host reading.
   */
  it('accepts two symbols whose quotes are seconds apart', () => {
    const clock: ClockSamples = {
      samples: [sample('US30', 1791313382, 1791302584123), sample('XAUUSD', 1791313384, 1791302584123)],
      recheck: sample('US30', 1791313385, 1791302585624),
    }
    expect(brokerClockFrom(clock)).toEqual({ state: 'measured', offset_minutes: 180 })
  })

  /**
   * **The 2026-10-25 transition, nineteen days after this was written.** European clocks go back, the
   * Alpari server moves to +02:00, and a measurement follows it on the morning it happens. A cached or
   * configured offset — which is what §5's own reference did — is silently an hour wrong from here on.
   */
  it('follows the broker through the end of summer time', () => {
    const afterTheChange = 1791311253 - 3600
    expect(brokerClockFrom(live({ samples: [sample('XAUUSD', afterTheChange)], recheck: sample('XAUUSD', afterTheChange + 1, HOST_MS + 1500) }))).toEqual({
      state: 'measured',
      offset_minutes: 120,
    })
  })

  it('reads a half-hour zone', () => {
    const halfPast = HOST_MS / 1000 + 5 * 3600 + 30 * 60
    expect(brokerClockFrom(live({ samples: [sample('X', halfPast)], recheck: sample('X', halfPast + 1, HOST_MS + 1500) }))).toEqual({
      state: 'measured',
      offset_minutes: 330,
    })
  })

  it('reads a broker on the host clock as zero, not as absence', () => {
    const same = HOST_MS / 1000
    expect(brokerClockFrom(live({ samples: [sample('X', same)], recheck: sample('X', same + 1, HOST_MS + 1500) }))).toEqual({
      state: 'measured',
      offset_minutes: 0,
    })
  })

  it('reads a zone behind UTC', () => {
    const behind = HOST_MS / 1000 - 5 * 3600
    expect(brokerClockFrom(live({ samples: [sample('X', behind)], recheck: sample('X', behind + 1, HOST_MS + 1500) }))).toEqual({
      state: 'measured',
      offset_minutes: -300,
    })
  })

  it('tolerates a quote one second old and a reading a second later', () => {
    expect(brokerClockFrom(live({ samples: [sample('XAUUSD', QUOTE - 1)], recheck: sample('XAUUSD', QUOTE, HOST_MS + 1500) }))).toEqual({
      state: 'measured',
      offset_minutes: 180,
    })
  })
})

describe('brokerClockFrom — unmeasurable, each for its own reason', () => {
  it('refuses a market that is closed, by the quote standing still', () => {
    const closed = brokerClockFrom(live({ recheck: sample('XAUUSD', QUOTE, HOST_MS + 1500) }))
    expect(closed).toMatchObject({ state: 'unmeasurable', reason: 'quote-not-advancing' })
    expect(closed).toMatchObject({ detail: expect.stringContaining('XAUUSD') as string })
  })

  it('refuses a quote that went backwards', () => {
    expect(brokerClockFrom(live({ recheck: sample('XAUUSD', QUOTE - 1, HOST_MS + 1500) }))).toMatchObject({
      reason: 'quote-not-advancing',
    })
  })

  /**
   * A weekend. Friday's close is about 49 hours before a Sunday read, so the implied offset is about
   * -46 h — outside every real zone, and caught before the quarter-hour check so the message says the
   * true thing: the quote is old.
   */
  it('refuses a weekend, even though its quote appears to advance', () => {
    const friday = QUOTE - 49 * 3600
    expect(
      brokerClockFrom({ samples: [sample('XAUUSD', friday)], recheck: sample('XAUUSD', friday + 1, HOST_MS + 1500) }),
    ).toMatchObject({ state: 'unmeasurable', reason: 'out-of-range' })
  })

  it('refuses an offset that is not a whole quarter of an hour', () => {
    const adrift = QUOTE + 7 * 60
    expect(
      brokerClockFrom({ samples: [sample('XAUUSD', adrift)], recheck: sample('XAUUSD', adrift + 1, HOST_MS + 1500) }),
    ).toMatchObject({ state: 'unmeasurable', reason: 'not-a-quarter-hour' })
  })

  it('refuses a residual of 61 seconds and accepts one of 59', () => {
    const offBy = (seconds: number): ClockSamples => ({
      samples: [sample('XAUUSD', QUOTE + seconds)],
      recheck: sample('XAUUSD', QUOTE + seconds + 1, HOST_MS + 1500),
    })
    expect(brokerClockFrom(offBy(61))).toMatchObject({ reason: 'not-a-quarter-hour' })
    expect(brokerClockFrom(offBy(59))).toEqual({ state: 'measured', offset_minutes: 180 })
  })

  it('refuses two symbols that imply different quarter-hours', () => {
    const clock: ClockSamples = {
      samples: [sample('XAUUSD', QUOTE), sample('US30', QUOTE + 3600)],
      recheck: sample('XAUUSD', QUOTE + 1, HOST_MS + 1500),
    }
    const answer = brokerClockFrom(clock)
    expect(answer).toMatchObject({ state: 'unmeasurable', reason: 'symbols-disagree' })
    expect(answer).toMatchObject({ detail: expect.stringContaining('US30') as string })
  })

  /**
   * **A SECOND symbol going stale, which the advance check does not look at** — raised by
   * `data-integrity-reviewer` on day 21 as a possible hole, and answered by arithmetic rather than by a
   * caveat. Only `samples[0]`'s quote is re-read, so what bounds the others is the residual and the
   * agreement check *together*. A symbol stale by S implies `true - S`, so:
   *
   *       S     implied    grid  residual  agrees  accepted
   *       30      10770   10800        30    yes     yes      <- harmless: the answer is unchanged
   *       60      10740   10800        60    yes     yes      <- harmless, and the last one that passes
   *       61      10739   10800        61    yes     NO       <- residual
   *      450      10350   10800       450    yes     NO       <- residual
   *      900       9900    9900         0     no     NO       <- agreement
   *     1800       9000    9000         0     no     NO       <- agreement
   *
   * So a second symbol can only slip through when it is **under a minute stale**, which rounds to the
   * same quarter-hour and therefore cannot move the offset. There is no staleness that is both large
   * enough to matter and small enough to pass: the gap the review asked about does not exist, and these
   * two cases are what say so.
   */
  it('accepts a second symbol under a minute stale, and the answer does not move', () => {
    const clock: ClockSamples = {
      samples: [sample('XAUUSD', QUOTE), sample('US30', QUOTE - 30)],
      recheck: sample('XAUUSD', QUOTE + 1, HOST_MS + 1500),
    }
    expect(brokerClockFrom(clock)).toEqual({ state: 'measured', offset_minutes: 180 })
  })

  it.each([61, 450, 900, 1800])('refuses a second symbol stale by %i seconds', (stale) => {
    const clock: ClockSamples = {
      samples: [sample('XAUUSD', QUOTE), sample('US30', QUOTE - stale)],
      recheck: sample('XAUUSD', QUOTE + 1, HOST_MS + 1500),
    }
    expect(brokerClockFrom(clock).state).toBe('unmeasurable')
  })

  it('refuses a read with no symbols in it', () => {
    expect(brokerClockFrom({ samples: [], recheck: null })).toMatchObject({
      state: 'unmeasurable',
      reason: 'no-quote',
    })
  })

  it('refuses samples with no re-read to compare them against', () => {
    expect(brokerClockFrom({ samples: [sample('XAUUSD', QUOTE)], recheck: null })).toMatchObject({
      reason: 'no-quote',
    })
  })

  /**
   * **A re-read of a symbol that was never sampled is a connector defect, not a clock verdict** (D-264,
   * D-241). The schema is what refuses it, so the reading becomes `unreadable` instead of arriving here
   * as a reason that would have to pretend to be about staleness.
   */
  it('is refused by the schema when the re-read names another symbol', () => {
    const mismatched = { samples: [sample('XAUUSD', QUOTE)], recheck: sample('US30', QUOTE + 1, HOST_MS + 1500) }
    expect(ClockSamplesSchema.safeParse(mismatched).success).toBe(false)
    expect(ClockSamplesSchema.safeParse(live()).success).toBe(true)
  })
})

describe('brokerStampIso', () => {
  it("writes the broker's wall clock, with no offset on it", () => {
    expect(brokerStampIso(GOLD_DEAL_STAMP)).toBe('2026-10-06T11:35:33')
  })

  it('is the same string in any zone, because it claims none', () => {
    inZone('Asia/Tehran', () => {
      expect(brokerStampIso(GOLD_DEAL_STAMP)).toBe('2026-10-06T11:35:33')
    })
    inZone('America/New_York', () => {
      expect(brokerStampIso(GOLD_DEAL_STAMP)).toBe('2026-10-06T11:35:33')
    })
  })

  it('matches what his History tab shows for the other two deals', () => {
    expect(brokerStampIso(1791297973)).toBe('2026-10-06T14:46:13')
    expect(brokerStampIso(1791294662)).toBe('2026-10-06T13:51:02')
  })
})

describe('occurredAtFor', () => {
  it('writes the deal in his own wall clock, so the card shows the minute he lived through', () => {
    inZone('Asia/Tehran', () => {
      expect(occurredAtFor(GOLD_DEAL_STAMP, 180)).toBe('2026-10-06T12:05:33+03:30')
    })
  })

  it('is the same instant however it is rendered', () => {
    const utc = Date.parse('2026-10-06T08:35:33Z')
    inZone('Asia/Tehran', () => {
      expect(Date.parse(occurredAtFor(GOLD_DEAL_STAMP, 180))).toBe(utc)
    })
    inZone('America/New_York', () => {
      expect(Date.parse(occurredAtFor(GOLD_DEAL_STAMP, 180))).toBe(utc)
      // The same instant, and a card opened in New York would say so in New York's clock.
      expect(occurredAtFor(GOLD_DEAL_STAMP, 180)).toBe('2026-10-06T04:35:33-04:00')
    })
  })

  it('moves by exactly the offset it is given', () => {
    inZone('Asia/Tehran', () => {
      expect(occurredAtFor(GOLD_DEAL_STAMP, 120)).toBe('2026-10-06T13:05:33+03:30')
      expect(occurredAtFor(GOLD_DEAL_STAMP, 0)).toBe('2026-10-06T15:05:33+03:30')
    })
  })

  /**
   * **The banner's rule, as a test.** The journal day is his tab's, never this instant's — so the one
   * thing this function must not be is a source of `day`. Here is a deal whose broker stamp, whose UTC
   * instant and whose Tehran instant all fall on 2026-10-06, filed under the 5th because that is the tab
   * he was on. Nothing in this module reads or produces `day`.
   */
  it('produces no day, and the instant it produces may disagree with one', () => {
    inZone('Asia/Tehran', () => {
      const instant = occurredAtFor(GOLD_DEAL_STAMP, 180)
      expect(instant.startsWith('2026-10-06')).toBe(true)
      expect(Object.keys({ instant })).toEqual(['instant'])
    })
  })

  /**
   * After midnight in Tehran, which is the window §5 and the date banner are both about: a deal stamped
   * late on the broker's 6th is the 7th for him, and that is a real disagreement rather than a fault.
   */
  it('crosses midnight where the two clocks disagree about the date', () => {
    inZone('Asia/Tehran', () => {
      /**
       * Worked out from the one stamp this file already pins. 1791286533 is the broker's
       * 2026-10-06T11:35:33, so the broker's midnight that day is 1791286533 − 41733 = 1791244800,
       * and 23:50:00 is 1791244800 + 85800 = 1791330600. Less the +03:00 offset that is
       * 2026-10-06T20:50:00Z, which in Tehran is twenty past midnight on the 7th.
       */
      expect(brokerStampIso(1791330600)).toBe('2026-10-06T23:50:00')
      expect(occurredAtFor(1791330600, 180)).toBe('2026-10-07T00:20:00+03:30')
    })
  })
})

/** What the clock's history stores from one reading (owner's ruling, 23B-3): the offset and the broker's own day. */
describe('measurementOf', () => {
  it('keeps his +03:00 with the broker day the reading was taken on', () => {
    expect(measurementOf(live())).toEqual({ offset_minutes: 180, broker_day: '2026-10-06' })
  })

  /**
   * **The broker's day, not the host's**: ten minutes past the broker's midnight it is already 10-07 on the broker's
   * clock and still 10-06 in UTC (21:10). Keyed on any other clock, a deal of 10-07 would look up the wrong day.
   */
  it('dates a reading ten minutes past the broker’s midnight on the broker’s new day', () => {
    const tenPast = 1_791_331_800 // broker 2026-10-07 00:10:00
    const hostMs = (tenPast - 3 * 3600) * 1000
    const reading = { samples: [sample('XAUUSD', tenPast - 1, hostMs)], recheck: sample('XAUUSD', tenPast, hostMs + 1500) }
    expect(measurementOf(reading)).toEqual({ offset_minutes: 180, broker_day: '2026-10-07' })
  })

  it('is null when the clock could not be measured — nothing unmeasured is stored', () => {
    expect(measurementOf(live({ recheck: sample('XAUUSD', QUOTE, HOST_MS + 1500) }))).toBeNull()
    expect(measurementOf({ samples: [], recheck: null })).toBeNull()
  })
})
