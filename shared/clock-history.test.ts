import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { occurredAtFor } from './broker-clock.ts'
import { clockBasis, clockChanges, offsetBy, offsetFor, placeBy, placeStamp, withReading, type Measurement } from './clock-history.ts'
import { localDay } from './time.ts'

/**
 * **A deal is placed with the offset valid on its own date** (owner's ruling, 23B-3; D-348), across Alpari's expected
 * change from +03:00 to +02:00 on 2026-10-25. Every expected value is worked by hand. His clock is Tehran, +03:30 all
 * year.
 *
 *   broker 2026-10-23 22:50   +03:00 → 19:50 UTC → Tehran 23:20 on 10-23   (the right day)
 *                             +02:00 → 20:50 UTC → Tehran 00:20 on 10-24   (one day late)
 *   broker 2026-10-23 23:50   +03:00 → 20:50 UTC → Tehran 00:20 on 10-24
 *                             +02:00 → 21:50 UTC → Tehran 01:20 on 10-24   (same day, an hour late)
 *
 * **Why both stamps.** The owner asked for a deal at 23:50 broker time. At 23:50 the two offsets land on the **same**
 * local day — it proves the instant, not the day. The day flips only for broker 22:30–23:30, so 22:50 proves the day.
 *
 * Red-proof: `offsetFor` made to return the latest measurement (today's, +02:00) turns the 10-23 cases red.
 */

const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const broker = (day: string, time: string): number => Date.parse(`${day}T${time}:00Z`) / 1000

/** Measured on 10-08 and on the Friday before the change at +03:00; today, after it, at +02:00. */
const ACROSS_THE_CHANGE: [Measurement, ...Measurement[]] = [
  { broker_day: '2026-10-08', offset_minutes: 180 },
  { broker_day: '2026-10-23', offset_minutes: 180 },
  { broker_day: '2026-10-26', offset_minutes: 120 },
]

const placed = (stamp: number, measurements: [Measurement, ...Measurement[]]) => {
  const { offset_minutes, assumed } = offsetFor(stamp, measurements)
  const instant = occurredAtFor(stamp, offset_minutes)
  return { instant, day: localDay(new Date(Date.parse(instant))), assumed }
}

describe('offsetFor across +03:00 → +02:00', () => {
  it('places a deal of broker 10-23 22:50 on his 10-23, at 23:20 — not on 10-24', () => {
    expect(placed(broker('2026-10-23', '22:50'), ACROSS_THE_CHANGE)).toEqual({
      instant: '2026-10-23T23:20:00+03:30', day: '2026-10-23', assumed: false,
    })
  })

  it('places a deal of broker 10-23 23:50 at his 00:20 — not 01:20', () => {
    expect(placed(broker('2026-10-23', '23:50'), ACROSS_THE_CHANGE)).toEqual({
      instant: '2026-10-24T00:20:00+03:30', day: '2026-10-24', assumed: false,
    })
  })

  it('places a deal after the change with the new offset', () => {
    expect(placed(broker('2026-10-26', '22:50'), ACROSS_THE_CHANGE)).toEqual({
      instant: '2026-10-27T00:20:00+03:30', day: '2026-10-27', assumed: false,
    })
  })

  /** 10-15 lies between two measurements that agree (+03:00 on 10-08 and 10-23): nothing to doubt. */
  it('does not doubt a date between two measurements that agree', () => {
    expect(offsetFor(broker('2026-10-15', '12:00'), ACROSS_THE_CHANGE)).toEqual({ offset_minutes: 180, assumed: false })
  })
})

describe('offsetFor when no measurement vouches for the date — "clock assumed"', () => {
  /** His first deals, 10-06, before the first kept measurement: the earliest known offset, flagged. */
  it('uses the earliest known offset before the first measurement, and says so', () => {
    expect(offsetFor(broker('2026-10-06', '11:35'), ACROSS_THE_CHANGE)).toEqual({ offset_minutes: 180, assumed: true })
  })

  /** Measured +03:00 on 10-23 and +02:00 on 10-28 only: the change is somewhere in 10-24…10-27 (owner's ruling). */
  it('uses the earlier offset in a gap between two that disagree, and says so', () => {
    const gap: [Measurement, ...Measurement[]] = [
      { broker_day: '2026-10-23', offset_minutes: 180 },
      { broker_day: '2026-10-28', offset_minutes: 120 },
    ]
    expect(offsetFor(broker('2026-10-26', '12:00'), gap)).toEqual({ offset_minutes: 180, assumed: true })
    expect(offsetFor(broker('2026-10-28', '12:00'), gap)).toEqual({ offset_minutes: 120, assumed: false })
    expect(offsetFor(broker('2026-10-23', '12:00'), gap)).toEqual({ offset_minutes: 180, assumed: false })
  })

  it('doubts a broker day measured with two offsets, using the first taken', () => {
    const changeDay: [Measurement, ...Measurement[]] = [
      { broker_day: '2026-10-25', offset_minutes: 180 },
      { broker_day: '2026-10-25', offset_minutes: 120 },
    ]
    expect(offsetFor(broker('2026-10-25', '12:00'), changeDay)).toEqual({ offset_minutes: 180, assumed: true })
  })

  /**
   * **The days after it take the later offset** (owner's ruling, 2026-10-10, closing D-381's open question). The clock
   * moved *during* 10-25, so the second measurement is the one in force when the day ended:
   *
   *   broker 2026-10-26 22:50   +02:00 → 20:50 UTC → Tehran 00:20 on 10-27
   *                             +03:00 → 19:50 UTC → Tehran 23:20 on 10-26   (an hour early, and the day before)
   *
   * Red-proof: `offsetFor` taking the day's first measurement for a later date (as it did) places it on 10-26.
   */
  it('places the days after a day measured with two offsets by the later one', () => {
    const changeDay: [Measurement, ...Measurement[]] = [
      { broker_day: '2026-10-23', offset_minutes: 180 },
      { broker_day: '2026-10-25', offset_minutes: 180 },
      { broker_day: '2026-10-25', offset_minutes: 120 },
    ]
    expect(placed(broker('2026-10-26', '22:50'), changeDay)).toEqual({
      instant: '2026-10-27T00:20:00+03:30', day: '2026-10-27', assumed: false,
    })
    // The change day itself is still doubted, by its first; the Friday before it is untouched.
    expect(offsetFor(broker('2026-10-25', '12:00'), changeDay)).toEqual({ offset_minutes: 180, assumed: true })
    expect(offsetFor(broker('2026-10-23', '22:50'), changeDay)).toEqual({ offset_minutes: 180, assumed: false })
  })

  it('still doubts a later day when the next measurement disagrees with the later offset', () => {
    const movedAgain: [Measurement, ...Measurement[]] = [
      { broker_day: '2026-10-25', offset_minutes: 180 },
      { broker_day: '2026-10-25', offset_minutes: 120 },
      { broker_day: '2026-10-30', offset_minutes: 180 },
    ]
    expect(offsetFor(broker('2026-10-27', '12:00'), movedAgain)).toEqual({ offset_minutes: 120, assumed: true })
  })

  it('is today’s offset, measured, for a deal of today', () => {
    expect(offsetFor(broker('2026-10-08', '14:00'), [{ broker_day: '2026-10-08', offset_minutes: 180 }])).toEqual({
      offset_minutes: 180, assumed: false,
    })
  })
})

describe('placeStamp and withReading (23B-4)', () => {
  it('places a stamp exactly as offsetFor and occurredAtFor do by hand', () => {
    expect(placeStamp(broker('2026-10-23', '22:50'), ACROSS_THE_CHANGE)).toEqual({
      instant: '2026-10-23T23:20:00+03:30', day: '2026-10-23', offset_minutes: 180, assumed: false,
    })
  })

  it('puts this read’s own measurement last, after everything kept', () => {
    const today = { broker_day: '2026-10-27', offset_minutes: 120 }
    expect(withReading(ACROSS_THE_CHANGE, today)).toEqual([...ACROSS_THE_CHANGE, today])
    expect(withReading([], today)).toEqual([today])
  })
})

describe('clockChanges — the one-time notice (23B-4)', () => {
  const kept = (broker_day: string, offset_minutes: number, noticed_at: string | null = null) => ({ broker_day, offset_minutes, noticed_at })

  it('names a measurement whose offset differs from the one before it', () => {
    expect(clockChanges([kept('2026-10-20', 180), kept('2026-10-23', 180), kept('2026-10-26', 120)])).toEqual([
      { broker_day: '2026-10-26', from_minutes: 180, to_minutes: 120 },
    ])
  })

  it('says nothing about the first measurement ever — nothing moved', () => {
    expect(clockChanges([kept('2026-10-20', 180)])).toEqual([])
    expect(clockChanges([])).toEqual([])
  })

  it('never offers a change he dismissed again', () => {
    expect(clockChanges([kept('2026-10-20', 180), kept('2026-10-26', 120, '2026-10-26T10:00:00+03:30')])).toEqual([])
  })

  it('names a day measured with two offsets, in the order they were taken', () => {
    expect(clockChanges([kept('2026-10-25', 180), kept('2026-10-25', 120)])).toEqual([
      { broker_day: '2026-10-25', from_minutes: 180, to_minutes: 120 },
    ])
  })
})

/**
 * **Never a wrong offset without saying so** (`scope-warden`'s redirect, 23B-4). A clock that changes once, at a broker
 * midnight (Alpari's moves at 03:00 on a Sunday, when no deal is made), measured truthfully on a random set of days
 * ending with the read's own:
 * whatever `offsetFor` answers without `assumed` must be the offset that was really in force on the stamp's date. A
 * deterministic generator, so a failure is reproducible from its seed.
 */
describe('offsetFor, over random histories', () => {
  it('is right on every date it does not mark assumed', () => {
    let seed = 20_261_025
    const next = (below: number): number => {
      // Park–Miller: every product stays below 2^53, so the sequence is exact and the same on every run.
      seed = (seed * 48_271) % 2_147_483_647
      return seed % below
    }
    const dayOf = (index: number): string => brokerDay(Date.UTC(2026, 9, 1) / 1000 + index * 86_400)
    let judged = 0
    for (let trial = 0; trial < 2_000; trial += 1) {
      const change = 1 + next(28)
      const before = 15 * (next(57) - 28)
      const after = before + 15 * (1 + next(8)) * (next(2) === 0 ? 1 : -1)
      const truth = (index: number): number => (index < change ? before : after)
      // The last day is always measured: it is the read itself, which every sync appends (`withReading`), so no deal is
      // ever dated after the latest measurement.
      const measured = Array.from({ length: 30 }, (_unused, index) => index).filter((index) => index === 29 || next(4) === 0)
      const [first, ...rest] = measured.map((index) => ({ broker_day: dayOf(index), offset_minutes: truth(index) }))
      if (first === undefined) continue
      const day = next(30)
      const chosen = offsetFor(brokerUnixOf(dayOf(day), next(86_400)), [first, ...rest])
      if (chosen.assumed) continue
      judged += 1
      expect({ trial, day, offset: chosen.offset_minutes }).toEqual({ trial, day, offset: truth(day) })
    }
    // A generator that never produced a measured date would pass vacuously — it did once, before Park–Miller.
    expect(judged).toBeGreaterThan(500)
  })
})

function brokerDay(unix: number): string {
  return new Date(unix * 1000).toISOString().split('T')[0] ?? ''
}
function brokerUnixOf(day: string, second: number): number {
  return Date.parse(`${day}T00:00:00Z`) / 1000 + second
}

/**
 * **What a read places by** (D-380, owner's ruling 2026-10-10). A weekend read cannot measure the clock; the latest
 * measurement stored for the login stands in, and every placement through it is assumed. Nothing stored: nothing.
 */
describe('clockBasis', () => {
  const THURSDAY: Measurement = { broker_day: '2026-10-08', offset_minutes: 180 }
  const FRIDAY: Measurement = { broker_day: '2026-10-09', offset_minutes: 180 }
  const READ: Measurement = { broker_day: '2026-10-12', offset_minutes: 180 }
  const SATURDAY_NOON = Date.parse('2026-10-10T12:00:00Z') / 1000

  it('places by the history and this read\'s measurement when it measured one — nothing forced', () => {
    const basis = clockBasis([FRIDAY], READ)
    expect(basis).toEqual({ history: withReading([FRIDAY], READ), storedFrom: null })
    if (basis === null) throw new Error('measured')
    expect(placeBy(basis, SATURDAY_NOON)).toEqual(placeStamp(SATURDAY_NOON, basis.history))
  })

  it('stands in the latest stored measurement when this read could not measure, and marks every placement assumed', () => {
    const basis = clockBasis([THURSDAY, FRIDAY], null)
    expect(basis).toEqual({ history: [THURSDAY, FRIDAY], storedFrom: FRIDAY })
    if (basis === null) throw new Error('stored')
    // Friday's own deal would be vouched for by Friday's measurement; on a weekend read it is still assumed.
    const fridayNoon = Date.parse('2026-10-09T12:00:00Z') / 1000
    expect(offsetFor(fridayNoon, basis.history)).toEqual({ offset_minutes: 180, assumed: false })
    expect(offsetBy(basis, fridayNoon)).toEqual({ offset_minutes: 180, assumed: true })
    expect(placeBy(basis, fridayNoon)).toEqual({ ...placeStamp(fridayNoon, basis.history), assumed: true })
  })

  it('answers nothing when this read could not measure and nothing is stored — the caller refuses (D-321)', () => {
    expect(clockBasis([], null)).toBeNull()
  })
})

describe('clockBasis names the offset its placements use', () => {
  it('on a latest day measured with two offsets, the label is the one D-348 places a later date by, not the last row', () => {
    const before = { broker_day: '2026-10-25', offset_minutes: 180 }
    const after = { broker_day: '2026-10-25', offset_minutes: 120 }
    const basis = clockBasis([before, after], null)
    if (basis === null) throw new Error('stored')
    const thursday = Date.parse('2026-10-29T12:00:00Z') / 1000
    expect(basis.storedFrom).toEqual({ broker_day: '2026-10-25', offset_minutes: placeBy(basis, thursday).offset_minutes })
    // The later of the two, by the owner's ruling of 2026-10-10.
    expect(basis.storedFrom?.offset_minutes).toBe(120)
  })

  it('takes the latest day by its date, whatever order the list came in', () => {
    const basis = clockBasis([{ broker_day: '2026-10-09', offset_minutes: 180 }, { broker_day: '2026-10-02', offset_minutes: 180 }], null)
    expect(basis?.storedFrom?.broker_day).toBe('2026-10-09')
  })
})
