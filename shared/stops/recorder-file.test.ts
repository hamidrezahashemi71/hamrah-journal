import { describe, expect, it } from 'vitest'

import { RECORDER_20261008 } from './fixtures-53196379.ts'
import { readRecorderFile, recorderEvents, recorderSources } from './recorder-file.ts'

const EOL = '\r\n'
const HEADER = `#hamrah-events v1${EOL}`
const LINE = 'v1,POSITION,1791459962000,53196379,386788801,0,XAUUSD,4120.43,0.00'

describe('recorderEvents — a line that cannot be read is absent, never zero', () => {
  it('reads his 10-08 file whole: four POSITION lines and five EXIT lines', () => {
    const events = recorderEvents(RECORDER_20261008)
    expect(events.map((event) => event.type)).toEqual([
      'POSITION', 'EXIT', 'POSITION', 'POSITION', 'EXIT', 'EXIT', 'EXIT', 'POSITION', 'EXIT',
    ])
    expect(events[0]).toEqual({
      type: 'POSITION', broker_time_msc: 1791459962000, account: 53196379, position: 386788801, deal: 0,
      symbol: 'XAUUSD', sl: '4120.43', tp: '0.00',
    })
  })

  it('drops the last line when it has no end: the EA may still be writing it', () => {
    expect(recorderEvents(HEADER + LINE + EOL + LINE.slice(0, 20))).toHaveLength(1)
    expect(recorderEvents(HEADER + LINE)).toEqual([])
  })

  it('reads a file with LF line ends as well as CRLF', () => {
    expect(recorderEvents(`#hamrah-events v1\n${LINE}\n`)).toHaveLength(1)
  })

  it.each([
    ['no header', LINE + EOL + LINE + EOL],
    ['another version', `#hamrah-events v2${EOL}${LINE}${EOL}`],
    ['an empty file', ''],
  ])('reads nothing from a file with %s', (_label, text) => {
    expect(recorderEvents(text)).toEqual([])
  })

  it.each([
    ['eight fields', 'v1,POSITION,1791459962000,53196379,386788801,0,XAUUSD,4120.43'],
    ['ten fields', `${LINE},extra`],
    ['another version', LINE.replace('v1,', 'v2,')],
    ['a kind reserved for the live assistant', LINE.replace('POSITION', 'DEAL')],
    ['an unknown kind', LINE.replace('POSITION', 'position')],
    ['a time that is not digits', LINE.replace('1791459962000', '1791459962000.5')],
    ['a zero time', LINE.replace('1791459962000', '0')],
    ['an empty stop', LINE.replace('4120.43', '')],
    ['a negative stop', LINE.replace('4120.43', '-4120.43')],
    ['a stop in another script', LINE.replace('4120.43', '۴۱۲۰.۴۳')],
    ['a POSITION line naming a deal', LINE.replace(',0,XAUUSD', ',342973295,XAUUSD')],
    ['an EXIT line without its deal', LINE.replace('POSITION', 'EXIT')],
    ['a symbol with a space', LINE.replace('XAUUSD', 'XAU USD')],
  ])('skips a line with %s, and keeps the lines around it', (_label, bad) => {
    const events = recorderEvents(HEADER + LINE + EOL + bad + EOL + LINE + EOL)
    expect(events).toHaveLength(2)
  })
})

describe('lost lines — a file that lost one is a gap for its day', () => {
  it('counts nothing lost in his files', () => {
    expect(readRecorderFile(RECORDER_20261008).dropped).toBe(0)
  })

  it.each([
    ['a torn line merged with the next', HEADER + LINE.slice(0, 30) + LINE + EOL, 1],
    ['an unended last piece', HEADER + LINE + EOL + LINE.slice(0, 20), 1],
    ['a malformed line', HEADER + LINE.replace('4120.43', '-1') + EOL, 1],
    ['no header', LINE + EOL + LINE + EOL, 2],
  ])('counts %s as lost', (_label, text, dropped) => {
    expect(readRecorderFile(text).dropped).toBe(dropped)
  })

  it('does not count a well-formed line of a kind kept for later as lost', () => {
    expect(readRecorderFile(HEADER + LINE.replace('POSITION', 'NEWS') + EOL)).toEqual({ events: [], dropped: 0 })
  })

  it('names the broker day of every file that lost a line or could not be read', () => {
    const sources = recorderSources([
      { name: 'events-53196379-20261008.csv', text: RECORDER_20261008 },
      { name: 'events-53196379-20261009.csv', text: HEADER + LINE },
      { name: 'events-53196379-20261010.csv', unreadable: true },
    ])
    expect(sources.gapDays).toEqual(['2026-10-09', '2026-10-10'])
    expect(sources.events).toHaveLength(9)
  })
})
