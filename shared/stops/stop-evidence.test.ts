import { describe, expect, it } from 'vitest'

import type { Measurement } from '../clock-history.ts'
import { LOG_20261006, RECORDER_20261006, RECORDER_20261008 } from './fixtures-53196379.ts'
import { recorderEvents, recorderSources, type RecorderEvent } from './recorder-file.ts'
import {
  recorderLiveSince, secondsWithoutStop, stopsFor, type PositionFacts, type StopSources,
} from './stop-evidence.ts'
import { placeLogModifies } from './log-stops.ts'
import { logModifies } from './terminal-log.ts'

const ACCOUNT = 53196379
const TEHRAN = 210
const GOLD = 100
const NO_ORDER_STOP = { read: true, stop_scaled: null, target_scaled: null } as const
const MEASURED: [Measurement] = [{ broker_day: '2026-10-06', offset_minutes: 180 }]
const unixOf = (brokerStamp: string): number => Date.parse(`${brokerStamp}Z`) / 1000

const read = recorderSources([
  { name: 'events-53196379-20261006.csv', text: RECORDER_20261006 },
  { name: 'events-53196379-20261008.csv', text: RECORDER_20261008 },
])
const recorder = read.events
const logOf = (history: readonly [Measurement, ...Measurement[]]): StopSources['log'] =>
  placeLogModifies('20261006', logModifies(LOG_20261006, ACCOUNT), TEHRAN, history)
const HIS: StopSources = { recorder, recorderGapDays: read.gapDays, log: logOf(MEASURED), logDays: ['2026-10-06'] }

/** A position as the sync knows it: the opening deal's broker stamp, as his journal holds it. */
const facts = (position: number, entry: string, scale = GOLD): PositionFacts => ({
  account: ACCOUNT, position, scale, entry_broker_time_unix: unixOf(entry), entry_local_day: entry.slice(0, 10), order: NO_ORDER_STOP,
})

describe('the live check on 53196379 — his own files, the numbers worked out by hand before the code', () => {
  it.each([
    ['386788801: set on the chart 24 s after the entry', 386788801, '2026-10-08T11:45:38', 412043, 24],
    ['386789618: the desktop\'s 4124.78, not the phone\'s later 4123.75', 386789618, '2026-10-08T11:47:13', 412478, 113],
    ['386812340: check R\'s trade, written after the lock was released', 386812340, '2026-10-08T12:47:02', 411605, 5],
  ])('%s', (_label, position, entry, stop, seconds) => {
    const stops = stopsFor(facts(position, entry), HIS)
    expect(stops.whenSet).toMatchObject({ source: 'RECORDER', stop_scaled: stop, target_scaled: null })
    expect(secondsWithoutStop(stops.whenSet, unixOf(entry))).toBe(seconds)
  })

  it('385779063 on 10-06: "stop when set — from this terminal\'s log", 1 min 40 s without a stop', () => {
    const entry = '2026-10-06T13:31:19'
    const stops = stopsFor(facts(385779063, entry), HIS)
    expect(stops.whenSet).toEqual({
      source: 'TERMINAL_LOG', stop_scaled: 415294, target_scaled: 415820,
      broker_time_unix: unixOf('2026-10-06T13:32:59'), clock_assumed: false,
    })
    expect(secondsWithoutStop(stops.whenSet, unixOf(entry))).toBe(100)
    expect(stops.atClose).toEqual({ stop_scaled: 415294, target_scaled: 415820 })
  })

  it('reads US30 at its own scale, from a log that writes its zero as 0.0', () => {
    const stops = stopsFor(facts(385787639, '2026-10-06T13:51:02', 10), HIS)
    expect(stops.whenSet).toMatchObject({ source: 'TERMINAL_LOG', stop_scaled: 513321, target_scaled: 517697 })
    expect(stops.atClose).toEqual({ stop_scaled: 513321, target_scaled: 517697 })
  })

  it('leaves a trade closed before any stop with none when set, and "none" at close', () => {
    const stops = stopsFor(facts(385781746, '2026-10-06T13:36:04'), HIS)
    expect(stops).toEqual({ whenSet: null, startup: null, atClose: { stop_scaled: null, target_scaled: null } })
  })

  it('says "clock assumed" when no measurement vouches for the log\'s date', () => {
    const later: StopSources = { recorder, recorderGapDays: [], log: logOf([{ broker_day: '2026-10-09', offset_minutes: 180 }]), logDays: ['2026-10-06'] }
    expect(stopsFor(facts(385779063, '2026-10-06T13:31:19'), later).whenSet?.clock_assumed).toBe(true)
  })
})

const line = (type: RecorderEvent['type'], second: number, sl: string, deal = 0): RecorderEvent => ({
  type, broker_time_msc: (unixOf('2026-10-20T10:00:00') + second) * 1000, account: ACCOUNT, position: 1, deal,
  symbol: 'XAUUSD', sl, tp: '0.00',
})
const one = facts(1, '2026-10-20T10:00:00')
const only = (events: RecorderEvent[], gapDays: string[] = []): StopSources => ({ recorder: events, recorderGapDays: gapDays, log: [], logDays: [] })

describe('stopsFor — which source is "when set", and when none is', () => {
  it('takes the opening order\'s stop first: zero minutes, and the recorder never saw it', () => {
    const fromOrder = { ...one, order: { read: true, stop_scaled: 400000, target_scaled: 410000 } as const }
    const stops = stopsFor(fromOrder, only([line('POSITION', 60, '4001.00')]))
    expect(stops.whenSet).toMatchObject({ source: 'ORDER', stop_scaled: 400000, target_scaled: 410000 })
    expect(secondsWithoutStop(stops.whenSet, one.entry_broker_time_unix)).toBe(0)
  })

  it('never takes a stop seen at startup as "when set", nor a move after it', () => {
    const stops = stopsFor(one, only([line('STARTUP', 30, '4000.00'), line('POSITION', 60, '4001.00')]))
    expect(stops.whenSet).toBeNull()
    expect(stops.startup).toEqual({ stop_scaled: 400000, target_scaled: null })
  })

  it('takes nothing after a startup that saw no stop: one may have been set and removed while the EA was off', () => {
    const stops = stopsFor(one, only([line('STARTUP', 30, '0.00'), line('POSITION', 60, '4001.00')]))
    expect(stops.whenSet).toBeNull()
    expect(stops.startup).toEqual({ stop_scaled: null, target_scaled: null })
  })

  it('answers nothing when the opening order was not read: a stop on it leaves no POSITION line (D-314)', () => {
    const unread = { ...one, order: { read: false } as const }
    expect(stopsFor(unread, only([line('POSITION', 60, '4160.00')])).whenSet).toBeNull()
  })

  it('takes nothing across a day whose file lost a line: the lost line may have set the stop', () => {
    const lines = [line('POSITION', 60, '4160.00')]
    expect(stopsFor(one, only(lines, ['2026-10-20'])).whenSet).toBeNull()
    expect(stopsFor(one, only(lines, ['2026-10-19', '2026-10-21'])).whenSet).toMatchObject({ source: 'RECORDER' })
  })

  it('stops at a line it cannot read at the scale: it may be the one that set the stop', () => {
    const stops = stopsFor(one, only([line('POSITION', 30, '4000.005'), line('POSITION', 60, '4001.00')]))
    expect(stops.whenSet).toBeNull()
  })

  it('reads a stop written to 8 decimals, as the EA does when it cannot read the digits', () => {
    expect(stopsFor(one, only([line('POSITION', 30, '4000.50000000')])).whenSet?.stop_scaled).toBe(400050)
  })

  it('shows the last closing deal\'s stop at close once, however many copies of the EA wrote it', () => {
    const exit = line('EXIT', 90, '4002.00', 7)
    expect(stopsFor(one, only([line('EXIT', 80, '4001.00', 6), exit, exit])).atClose).toEqual({ stop_scaled: 400200, target_scaled: null })
  })

  it('shows no stop at close when a file from the entry on lost a line: it may have been the last exit', () => {
    const exits = [line('EXIT', 80, '4001.00', 6)]
    expect(stopsFor(one, only(exits, ['2026-10-21'])).atClose).toBeNull()
    expect(stopsFor(one, only(exits, ['2026-10-19'])).atClose).toEqual({ stop_scaled: 400100, target_scaled: null })
  })
})

describe('the terminal\'s log — a one-off for the days before the recorder', () => {
  const modify = (sl: [string, string]): StopSources['log'][number] => ({
    position: 1, symbol: 'XAUUSD', before: { sl: sl[0], tp: '0.00' }, after: { sl: sl[1], tp: '0.00' },
    local_time: '13:31:00.000', local_day: '2026-10-20', broker_time_unix: unixOf('2026-10-20T10:01:00'), clock_assumed: false,
  })

  it('takes a stop set from zero', () => {
    expect(stopsFor(one, { recorder: [], recorderGapDays: [], logDays: ['2026-10-20'], log: [modify(['0.00', '4000.00'])] }).whenSet).toMatchObject({ source: 'TERMINAL_LOG' })
  })

  it("keeps the log's first stop for a position open when the recorder started, over a later recorder stop", () => {
    // Set to 4000 and removed on the desktop before the recorder existed; the EA then starts, sees none, and records 4160.
    const recorded = [line('STARTUP', 3600, '0.00'), line('POSITION', 4200, '4160.00')]
    const log = [modify(['0.00', '4000.00']), { ...modify(['4000.00', '0.00']), broker_time_unix: unixOf('2026-10-20T10:30:00') }]
    expect(stopsFor(one, { recorder: recorded, recorderGapDays: [], logDays: ['2026-10-20'], log }).whenSet).toMatchObject({ source: 'TERMINAL_LOG', stop_scaled: 400000 })
  })

  it('leaves it empty when the first stop it saw was already a move: the phone set it, out of this log', () => {
    const log = [modify(['3999.00', '4000.00']), modify(['0.00', '4001.00'])]
    expect(stopsFor(one, { recorder: [], recorderGapDays: [], logDays: ['2026-10-20'], log }).whenSet).toBeNull()
  })

  it('takes nothing when a day between the entry and the stop was not read: it may hold an earlier stop', () => {
    const nextDay = { ...modify(['0.00', '4000.00']), local_day: '2026-10-21' }
    expect(stopsFor(one, { recorder: [], recorderGapDays: [], logDays: ['2026-10-21'], log: [nextDay] }).whenSet).toBeNull()
    expect(stopsFor(one, { recorder: [], recorderGapDays: [], logDays: ['2026-10-20', '2026-10-21'], log: [nextDay] }).whenSet)
      .toMatchObject({ source: 'TERMINAL_LOG' })
  })

  it('takes nothing after a removal it saw: the stop removed was set where this log could not see', () => {
    const log = [modify(['3990.00', '0.00']), { ...modify(['0.00', '4000.00']), broker_time_unix: unixOf('2026-10-20T10:05:00') }]
    expect(stopsFor(one, { recorder: [], recorderGapDays: [], logDays: ['2026-10-20'], log }).whenSet).toBeNull()
  })

  it('is never consulted for a position opened after the recorder started', () => {
    const running = [{ ...line('POSITION', -60, '1.00'), position: 2 }]
    expect(stopsFor(one, { recorder: running, recorderGapDays: [], logDays: ['2026-10-20'], log: [modify(['0.00', '4000.00'])] }).whenSet).toBeNull()
  })

  it('gives way to the recorder when both saw the stop being set', () => {
    const sources = { recorder: [line('POSITION', 30, '4001.00')], recorderGapDays: [], logDays: ['2026-10-20'], log: [modify(['0.00', '4000.00'])] }
    expect(stopsFor(one, sources).whenSet).toMatchObject({ source: 'RECORDER', stop_scaled: 400100 })
  })
})

describe('recorderLiveSince and secondsWithoutStop', () => {
  it('marks the recorder running from its first POSITION or STARTUP line, never a backfilled EXIT', () => {
    expect(recorderLiveSince(recorder, ACCOUNT)).toBe(1791459962)
    expect(recorderLiveSince(recorderEvents(RECORDER_20261006), ACCOUNT)).toBeNull()
  })

  it('is absent without a stop, and never negative', () => {
    expect(secondsWithoutStop(null, 100)).toBeNull()
    expect(secondsWithoutStop({ source: 'RECORDER', broker_time_unix: 99 }, 100)).toBeNull()
    expect(secondsWithoutStop({ source: 'RECORDER', broker_time_unix: Number.NaN }, 100)).toBeNull()
  })

  it('refuses a log date that is not YYYYMMDD rather than placing it at NaN', () => {
    expect(() => placeLogModifies('2026-10-06', logModifies(LOG_20261006, ACCOUNT), TEHRAN, MEASURED)).toThrow('YYYYMMDD')
  })
})
