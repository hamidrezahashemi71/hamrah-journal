/**
 * **An exchange's wall clock, read from the browser's own time-zone database** (FIELD-3, D-635).
 *
 * The one file sanctioned to touch `Intl.DateTimeFormat` (`shared/no-locale-digits.test.ts`, `SANCTIONED_INTL`):
 * it is used as a *reader*, never a formatter. `formatToParts` is asked for Latin digits in a 24-hour clock and each
 * part goes straight through `Number()` — no string it builds ever reaches the screen. That is what lets DST be
 * automatic: London, New York and Sydney move their clocks on dates their governments choose, and the browser's tz
 * database already knows them; a hand-written rule would be one more thing to edit when a rule changes.
 */

/** A zone's local calendar and clock at one instant, as integers. `weekday` is 0 (Sunday) … 6 (Saturday). */
export interface ZoneTime {
  readonly y: number
  readonly m: number
  readonly d: number
  readonly weekday: number
  readonly hh: number
  readonly mm: number
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

const readers = new Map<string, Intl.DateTimeFormat>()

function readerOf(zone: string): Intl.DateTimeFormat {
  let reader = readers.get(zone)
  if (reader === undefined) {
    reader = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      numberingSystem: 'latn',
      hourCycle: 'h23',
      weekday: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    })
    readers.set(zone, reader)
  }
  return reader
}

export function zoneClock(zone: string, instantMs: number): ZoneTime {
  const parts = new Map(readerOf(zone).formatToParts(instantMs).map((part) => [part.type, part.value]))
  const number = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.get(type))
  const weekday = WEEKDAYS.indexOf((parts.get('weekday') ?? '') as (typeof WEEKDAYS)[number])
  if (weekday < 0) throw new Error(`zoneClock: no weekday read for ${zone}`)
  return { y: number('year'), m: number('month'), d: number('day'), weekday, hh: number('hour'), mm: number('minute') }
}

/** The zone's offset from UTC at an instant, in minutes (London in summer: 60; New York in winter: -300). */
export function zoneOffsetMin(zone: string, instantMs: number): number {
  const at = zoneClock(zone, instantMs)
  const asUtc = Date.UTC(at.y, at.m - 1, at.d, at.hh, at.mm)
  return Math.round((asUtc - Math.floor(instantMs / 60_000) * 60_000) / 60_000)
}

/**
 * The instant at which the zone's clock reads `y-m-d hh:00`. A guess at UTC, corrected twice by the offset — the
 * second pass settles the case where the guess and the answer sit on two sides of a DST change. Every session hour
 * (07:00–18:00) is far from the 01:00–03:00 changes, so the wall time always exists and is never doubled.
 */
export function instantOf(zone: string, y: number, m: number, d: number, hh: number): number {
  const wall = Date.UTC(y, m - 1, d, hh)
  let guess = wall - zoneOffsetMin(zone, wall) * 60_000
  guess = wall - zoneOffsetMin(zone, guess) * 60_000
  return guess
}

/**
 * **The browser's own zone's name** (WRAP-3-LIVE item 2, D-763) — read here, the one file sanctioned to touch
 * `Intl.DateTimeFormat`, and never a formatter: only the IANA name is read back, which carries no digit.
 */
export const browserTimeZone = (): string | undefined => Intl.DateTimeFormat().resolvedOptions().timeZone
