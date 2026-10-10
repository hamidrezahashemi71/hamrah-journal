import { describe, expect, it } from 'vitest'

import { durationText, stopLinesOf, type StopFacts } from './stopLines.ts'

/** His cards after the live check (day 23C-2): the broker stamps as the sync writes them. */
const NONE: StopFacts = {
  stop_price_scaled: null, stop_source: null, stop_set_broker_time: null, mt5_broker_time: '2026-10-08T11:47:13',
  startup_stop_scaled: null, startup_target_scaled: null, close_stop_scaled: null, close_target_scaled: null,
}
const UNITS = { h: 'h', min: 'min', s: 's' }

describe('stopLinesOf', () => {
  it('draws "stop when set" with its source and the seconds derived from the two broker stamps', () => {
    const card = { ...NONE, stop_price_scaled: 412_478, stop_source: 'RECORDER', stop_set_broker_time: '2026-10-08T11:49:06', close_stop_scaled: 412_375 } as const
    expect(stopLinesOf(card)).toEqual([
      { line: 'when-set', stop: 412_478, source: 'RECORDER', seconds: 113, approximate: false },
      { line: 'close', stop: 412_375, target: null },
    ])
  })

  it('reads the seconds of a stop from this terminal\'s log as approximate: its time is placed, not the broker\'s own', () => {
    const card = { ...NONE, mt5_broker_time: '2026-10-06T13:31:19', stop_price_scaled: 415_294, stop_source: 'TERMINAL_LOG', stop_set_broker_time: '2026-10-06T13:32:59' } as const
    expect(stopLinesOf(card)[0]).toMatchObject({ seconds: 100, approximate: true })
  })

  it('says zero for a stop the opening order carried', () => {
    const card = { ...NONE, stop_price_scaled: 412_000, stop_source: 'ORDER', stop_set_broker_time: '2026-10-08T11:47:13' } as const
    expect(stopLinesOf(card)[0]).toMatchObject({ seconds: 0 })
  })

  it('draws no "when set" for a stop he typed — that stop is the position line\'s', () => {
    expect(stopLinesOf({ ...NONE, stop_price_scaled: 412_000 })).toEqual([])
  })

  it('leaves the seconds unknown when the card has no broker stamp of its entry', () => {
    const card = { ...NONE, mt5_broker_time: null, stop_price_scaled: 412_000, stop_source: 'RECORDER', stop_set_broker_time: '2026-10-08T11:49:06' } as const
    expect(stopLinesOf(card)[0]).toMatchObject({ seconds: null })
  })

  it('draws "seen at startup" when either half was seen, and nothing for a card with none of the three', () => {
    expect(stopLinesOf({ ...NONE, startup_target_scaled: 415_000 })).toEqual([{ line: 'startup', stop: null, target: 415_000 }])
    expect(stopLinesOf(NONE)).toEqual([])
  })
})

describe('durationText', () => {
  it.each([
    [0, '0 s'], [5, '5 s'], [24, '24 s'], [100, '1 min 40 s'], [113, '1 min 53 s'], [120, '2 min'], [3900, '1 h 5 min'], [7200, '2 h'],
  ])('%i s reads %s', (seconds, text) => {
    expect(durationText(seconds, UNITS)).toBe(text)
  })
})
