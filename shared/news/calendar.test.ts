import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT } from '../source-files.ts'

import {
  CALENDAR_HEADER, CALENDAR_HEADER_V1, CALENDAR_HEADER_V2, NEWS_WEIGHT_WINDOW_MINUTES, activeCurrencies, calendarFileOf, currenciesOf, isHigh,
  minutesFromNearestRelease, parseCalendar, type Importance,
} from './calendar.ts'

/** Recorder 1.40's and 1.50's range: 35 days back, 7 ahead of the time it wrote. */
const FROM = 1792000000 - 35 * 86_400
const TO = 1792000000 + 7 * 86_400
const ranged = (header: string, ...lines: string[]): string => `${[`${header},1792000000,${String(FROM)},${String(TO)}`, ...lines].join('\r\n')}\r\n`
/** A recorder 1.50 file: the v3 header, lines naming their importance. */
const file = (...lines: string[]): string => ranged(CALENDAR_HEADER, ...lines)
const NFP = 'v2,1001,840030016,1792069800,USD,nonfarm-payrolls,Nonfarm Payrolls,HIGH,end'
const ISM = 'v2,1002,840100001,1792072800,USD,ism-services-pmi,ISM Services PMI,MEDIUM,end'
/** The same releases as recorder 1.30 and 1.40 wrote them: eight fields, no importance — every one high-impact. */
const NFP_V1 = 'v1,1001,840030016,1792069800,USD,nonfarm-payrolls,Nonfarm Payrolls,end'
const ECB_V1 = 'v1,1003,999010001,1792072800,EUR,ecb-interest-rate-decision,ECB Interest Rate Decision,end'

describe('the recorder’s calendar file (5L-D; importance since 1.50, GREEN-4)', () => {
  it('reads every event line of a whole file, each with its importance', () => {
    const reading = parseCalendar(file(NFP, ISM, '#end,2'))
    expect(reading).toEqual({
      state: 'whole', written_unix: 1792000000, from_unix: FROM, to_unix: TO, skipped: 0,
      events: [
        { value_id: '1001', event_id: '840030016', at_unix: 1792069800, currency: 'USD', code: 'nonfarm-payrolls', name: 'Nonfarm Payrolls', importance: 'HIGH' },
        { value_id: '1002', event_id: '840100001', at_unix: 1792072800, currency: 'USD', code: 'ism-services-pmi', name: 'ISM Services PMI', importance: 'MEDIUM' },
      ],
    })
  })

  it('reads a recorder 1.40 file — no importance column — as all HIGH (his brief)', () => {
    const reading = parseCalendar(ranged(CALENDAR_HEADER_V2, NFP_V1, ECB_V1, '#end,2'))
    expect(reading).toMatchObject({ state: 'whole', from_unix: FROM, to_unix: TO, skipped: 0 })
    expect(reading.state === 'whole' ? reading.events.map((event) => [event.value_id, event.importance]) : null).toEqual([['1001', 'HIGH'], ['1003', 'HIGH']])
  })

  it('reads a recorder 1.30 file too, its range the one that EA read: an hour back, a week ahead (WRAP-2) — all HIGH', () => {
    const older = [`${CALENDAR_HEADER_V1},1792000000`, NFP_V1, '#end,1'].join(String.fromCharCode(10))
    expect(parseCalendar(older)).toMatchObject({ state: 'whole', written_unix: 1792000000, from_unix: 1792000000 - 3600, to_unix: TO, events: [{ value_id: '1001', importance: 'HIGH' }] })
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
    const reading = parseCalendar(file(NFP, 'v2,1003,1,notatime,USD,x,y,HIGH,end', 'v2,1004,1,1792069800,usd,x,y,HIGH,end', 'v2,1005,1,1792069800,USD,x,y,HIGH', '#end,4'))
    expect(reading.state === 'whole' ? [reading.events.map((event) => event.value_id), reading.skipped] : null).toEqual([['1001'], 3])
  })

  it('skips an importance it does not know, never guessing one, and a line of the other version under each header', () => {
    const v3 = parseCalendar(file(NFP, 'v2,1006,1,1792069800,USD,x,y,LOW,end', 'v2,1007,1,1792069800,USD,x,y,high,end', NFP_V1, '#end,4'))
    expect(v3.state === 'whole' ? [v3.events.map((event) => event.value_id), v3.skipped] : null).toEqual([['1001'], 3])
    const v2 = parseCalendar(ranged(CALENDAR_HEADER_V2, NFP_V1, ISM, '#end,2'))
    expect(v2.state === 'whole' ? [v2.events.map((event) => event.value_id), v2.skipped] : null).toEqual([['1001'], 1])
  })

  it('is not a calendar under a ranged header without its range, or a v1 header with one, or a header it does not know', () => {
    expect(parseCalendar([`${CALENDAR_HEADER},1792000000`, '#end,0'].join(String.fromCharCode(10)))).toEqual({ state: 'partial' })
    expect(parseCalendar([`${CALENDAR_HEADER_V2},1792000000`, '#end,0'].join(String.fromCharCode(10)))).toEqual({ state: 'partial' })
    expect(parseCalendar([`${CALENDAR_HEADER_V1},1792000000,1,2`, '#end,0'].join(String.fromCharCode(10)))).toEqual({ state: 'partial' })
    expect(parseCalendar(ranged('#hamrah-calendar v4', '#end,0'))).toEqual({ state: 'partial' })
  })

  it('names the file by the login', () => {
    expect(calendarFileOf(53196379)).toBe('calendar-53196379.csv')
  })

  it('lets only a HIGH release act', () => {
    expect([isHigh({ importance: 'HIGH' }), isHigh({ importance: 'MEDIUM' })]).toEqual([true, false])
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
 * **The EA writes what this reads** (recorder 1.50): its header, its line of nine fields ending `end`, its `#end`
 * line, and the importance it keeps — read off the EA's own source, so the two cannot drift apart unnoticed.
 */
describe('the recorder EA’s side of the calendar file', () => {
  const source = readFileSync(join(ROOT, 'recorder', 'HamrahRecorder.mq5'), 'utf8')

  it('writes the header, nine-field lines and the closing count this parser asks for', () => {
    expect(source).toContain(`StringFormat("${CALENDAR_HEADER},%I64d,%I64d,%I64d`)
    expect(source).toContain('(long)now, (long)range_from, (long)range_to')
    expect(source).toContain('StringFormat("v2,%I64u,%I64u,%I64d,%s,%s,%s,%s,end"')
    expect(source).toContain('StringFormat("#end,%d')
    expect(source).toContain('StringFormat("calendar-%I64d.csv", login)')
  })

  it('reads the calendar with the three calendar functions, and keeps high- and medium-impact releases with an exact time, named', () => {
    expect(source).toMatch(/CalendarValueHistory\(values,/)
    expect(source).toContain('(event.importance != CALENDAR_IMPORTANCE_HIGH && event.importance != CALENDAR_IMPORTANCE_MODERATE) || event.time_mode != CALENDAR_TIMEMODE_DATETIME')
    expect(source).toContain('event.importance == CALENDAR_IMPORTANCE_HIGH ? "HIGH" : "MEDIUM"')
  })
})

/**
 * CTX-1 (D-560): w_news reads the currencies with a high-impact release within ±30 minutes of now — the edges included,
 * a minute beyond them not. R22 and R23 do not read this: their own windows are `news-alerts.ts`'s, unchanged.
 */
describe('activeCurrencies', () => {
  const NOW = 1_760_000_000
  const at = (minutes: number, currency: string, importance: Importance = 'HIGH') => ({ at_unix: NOW + minutes * 60, currency, importance })
  it('takes a release from 30 minutes before to 30 minutes after, each currency once, sorted', () => {
    expect(activeCurrencies([at(-30, 'USD'), at(30, 'EUR'), at(0, 'USD')], NOW, NEWS_WEIGHT_WINDOW_MINUTES)).toEqual(['EUR', 'USD'])
  })
  it('leaves out a release a minute outside either edge', () => {
    expect(activeCurrencies([at(-31, 'USD'), at(31, 'EUR')], NOW, NEWS_WEIGHT_WINDOW_MINUTES)).toEqual([])
  })
  // GREEN-4 (D-985). Red-proof, against this file alone: `isHigh` taken out of `activeCurrencies` — USD came back.
  it('takes no medium release, however near — it weighs nothing, grades nothing, blocks no signal', () => {
    expect(activeCurrencies([at(0, 'USD', 'MEDIUM'), at(5, 'EUR')], NOW, NEWS_WEIGHT_WINDOW_MINUTES)).toEqual(['EUR'])
  })
})

describe('minutesFromNearestRelease (BRK-1, D-868)', () => {
  const NOW = 1_760_000_000
  const event = (minutes: number, currency = 'USD', importance: Importance = 'HIGH') =>
    ({ value_id: '1', event_id: '1', at_unix: NOW + minutes * 60, currency, code: 'x', name: 'x', importance })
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

  // GREEN-4 (D-985). Red-proof, against this file alone: `isHigh` taken out — the medium release at 5 was "nearest".
  it('measures from the nearest high-impact release, never a medium one', () => {
    expect(minutesFromNearestRelease(covering([event(5, 'USD', 'MEDIUM'), event(45)]), ['USD'], NOW)).toBe(-45)
    expect(minutesFromNearestRelease(covering([event(5, 'USD', 'MEDIUM')]), ['USD'], NOW)).toBeNull()
  })
})
