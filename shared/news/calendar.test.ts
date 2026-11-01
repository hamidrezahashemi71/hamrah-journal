import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT } from '../source-files.ts'

import { CALENDAR_HEADER, CALENDAR_HEADER_V1, NEWS_WEIGHT_WINDOW_MINUTES, activeCurrencies, calendarFileOf, currenciesOf, minutesFromNearestRelease, parseCalendar } from './calendar.ts'

const file = (...lines: string[]): string => `${[`${CALENDAR_HEADER},1792000000,${String(FROM)},${String(TO)}`, ...lines].join('\r\n')}\r\n`
/** Recorder 1.40's range: 35 days back, 7 ahead of the time it wrote. */
const FROM = 1792000000 - 35 * 86_400
const TO = 1792000000 + 7 * 86_400
const NFP = 'v1,1001,840030016,1792069800,USD,nonfarm-payrolls,Nonfarm Payrolls,end'
const ECB = 'v1,1002,999010001,1792072800,EUR,ecb-interest-rate-decision,ECB Interest Rate Decision,end'

describe('the recorder’s calendar file (5L-D)', () => {
  it('reads every event line of a whole file', () => {
    const reading = parseCalendar(file(NFP, ECB, '#end,2'))
    expect(reading).toEqual({
      state: 'whole', written_unix: 1792000000, from_unix: FROM, to_unix: TO, skipped: 0,
      events: [
        { value_id: '1001', event_id: '840030016', at_unix: 1792069800, currency: 'USD', code: 'nonfarm-payrolls', name: 'Nonfarm Payrolls' },
        { value_id: '1002', event_id: '999010001', at_unix: 1792072800, currency: 'EUR', code: 'ecb-interest-rate-decision', name: 'ECB Interest Rate Decision' },
      ],
    })
  })

  it('reads a whole file with no event as an empty calendar', () => {
    expect(parseCalendar(file('#end,0'))).toEqual({ state: 'whole', written_unix: 1792000000, from_unix: FROM, to_unix: TO, events: [], skipped: 0 })
  })

  it('is not a calendar while the EA is still writing it: no #end, or a count that does not match', () => {
    expect(parseCalendar(file(NFP))).toEqual({ state: 'partial' })
    expect(parseCalendar(file(NFP, '#end,2'))).toEqual({ state: 'partial' })
    expect(parseCalendar('')).toEqual({ state: 'partial' })
    expect(parseCalendar(`${CALENDAR_HEADER}`)).toEqual({ state: 'partial' })
  })

  it('skips and counts a line of another shape, and keeps the rest', () => {
    const reading = parseCalendar(file(NFP, 'v1,1003,1,notatime,USD,x,y,end', 'v1,1004,1,1792069800,usd,x,y,end', 'v1,1005,1,1792069800,USD,x,y', '#end,4'))
    expect(reading.state === 'whole' ? [reading.events.map((event) => event.value_id), reading.skipped] : null).toEqual([['1001'], 3])
  })

  it('reads a recorder 1.30 file too, its range the one that EA read: an hour back, a week ahead (WRAP-2)', () => {
    const older = [`${CALENDAR_HEADER_V1},1792000000`, NFP, '#end,1'].join(String.fromCharCode(10))
    expect(parseCalendar(older)).toMatchObject({ state: 'whole', written_unix: 1792000000, from_unix: 1792000000 - 3600, to_unix: TO })
  })

  it('is not a calendar under a v2 header without its range, or a v1 header with one', () => {
    expect(parseCalendar([`${CALENDAR_HEADER},1792000000`, '#end,0'].join(String.fromCharCode(10)))).toEqual({ state: 'partial' })
    expect(parseCalendar([`${CALENDAR_HEADER_V1},1792000000,1,2`, '#end,0'].join(String.fromCharCode(10)))).toEqual({ state: 'partial' })
  })

  it('names the file by the login', () => {
    expect(calendarFileOf(53196379)).toBe('calendar-53196379.csv')
  })
})

describe('the currencies a symbol trades on the calendar', () => {
  it.each([
    ['XAUUSD', ['USD']],
    ['XAUUSD.m', ['USD']],
    ['EURUSD', ['EUR', 'USD']],
    ['eurusd#', ['EUR', 'USD']],
    ['USDJPY', ['USD', 'JPY']],
    ['XAGEUR', ['EUR']],
    ['US30', []],
    ['BTCUSD', ['USD']],
  ])('%s → %j', (symbol, currencies) => {
    expect(currenciesOf(symbol)).toEqual(currencies)
  })
})

/**
 * **The EA writes what this reads** (recorder 1.40): its header, its line of eight fields ending `end`, and its `#end`
 * line — read off the EA's own source, so the two cannot drift apart unnoticed.
 */
describe('the recorder EA’s side of the calendar file', () => {
  const source = readFileSync(join(ROOT, 'recorder', 'HamrahRecorder.mq5'), 'utf8')

  it('writes the header, eight-field lines and the closing count this parser asks for', () => {
    expect(source).toContain(`StringFormat("${CALENDAR_HEADER},%I64d,%I64d,%I64d`)
    expect(source).toContain('(long)now, (long)range_from, (long)range_to')
    expect(source).toContain('StringFormat("v1,%I64u,%I64u,%I64d,%s,%s,%s,end"')
    expect(source).toContain('StringFormat("#end,%d')
    expect(source).toContain('StringFormat("calendar-%I64d.csv", login)')
  })

  it('reads the calendar with the three calendar functions, and keeps only high-impact releases with an exact time', () => {
    expect(source).toMatch(/CalendarValueHistory\(values,/)
    expect(source).toContain('event.importance != CALENDAR_IMPORTANCE_HIGH || event.time_mode != CALENDAR_TIMEMODE_DATETIME')
  })
})

/**
 * CTX-1 (D-560): w_news reads the currencies with a high-impact release within ±30 minutes of now — the edges included,
 * a minute beyond them not. R22 and R23 do not read this: their own windows are `news-alerts.ts`'s, unchanged.
 */
describe('activeCurrencies', () => {
  const NOW = 1_760_000_000
  const at = (minutes: number, currency: string) => ({ at_unix: NOW + minutes * 60, currency })
  it('takes a release from 30 minutes before to 30 minutes after, each currency once, sorted', () => {
    expect(activeCurrencies([at(-30, 'USD'), at(30, 'EUR'), at(0, 'USD')], NOW, NEWS_WEIGHT_WINDOW_MINUTES)).toEqual(['EUR', 'USD'])
  })
  it('leaves out a release a minute outside either edge', () => {
    expect(activeCurrencies([at(-31, 'USD'), at(31, 'EUR')], NOW, NEWS_WEIGHT_WINDOW_MINUTES)).toEqual([])
  })
})

describe('minutesFromNearestRelease (BRK-1, D-868)', () => {
  const NOW = 1_760_000_000
  const event = (minutes: number, currency = 'USD') => ({ value_id: '1', event_id: '1', at_unix: NOW + minutes * 60, currency, code: 'x', name: 'x' })
  const covering = (events: ReturnType<typeof event>[], from = NOW - 86_400, to = NOW + 86_400) => ({ from_unix: from, to_unix: to, events })

  it("is − while the release is ahead and + once it has passed, the nearest of the symbol's currencies", () => {
    expect(minutesFromNearestRelease(covering([event(45), event(-90), event(5, 'JPY')]), ['USD'], NOW)).toBe(-45)
    expect(minutesFromNearestRelease(covering([event(-20), event(90)]), ['USD'], NOW)).toBe(20)
  })

  it('takes the one ahead of two as near, and truncates seconds toward zero', () => {
    expect(minutesFromNearestRelease(covering([event(-30), event(30)]), ['USD'], NOW)).toBe(-30)
    expect(minutesFromNearestRelease(covering([{ ...event(0), at_unix: NOW + 59 }]), ['USD'], NOW)).toBe(0)
    expect(minutesFromNearestRelease(covering([{ ...event(0), at_unix: NOW - 119 }]), ['USD'], NOW)).toBe(1)
  })

  it("moves by 5 when the moment moves by one M5 bar (R4's shift)", () => {
    expect(minutesFromNearestRelease(covering([event(45)]), ['USD'], NOW + 300)).toBe(-40)
  })

  it('is null with no currency, no release of it, or a span the file does not cover around the moment', () => {
    expect(minutesFromNearestRelease(covering([event(45)]), [], NOW)).toBeNull()
    expect(minutesFromNearestRelease(covering([event(45, 'EUR')]), ['USD'], NOW)).toBeNull()
    expect(minutesFromNearestRelease(covering([event(45)], NOW - 44 * 60), ['USD'], NOW)).toBeNull()
    expect(minutesFromNearestRelease(covering([event(45)], NOW - 45 * 60), ['USD'], NOW)).toBe(-45)
  })
})
