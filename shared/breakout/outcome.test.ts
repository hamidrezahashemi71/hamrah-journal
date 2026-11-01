import { describe, expect, it } from 'vitest'

import { DAY_SECONDS } from '../broker-day.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { outcomeOf, type OutcomePlan, type OutcomeReading } from './outcome.ts'

/**
 * **BRK-2's stamp on hand-built M1 bars** (D-876) — a LONG plan at 1000 with its stop at 900: R = 100, the 1.5R mark 1150,
 * the level its entry. Saved at 12:00:30, so the walk starts at 12:01; the usual trigger is the 12:06 minute (its M5 bar
 * 12:05), so the fail window is the bars of 12:05, 12:10 and 12:15 and the follow window ends at 14:05 (R2). The morning
 * before is calm at 950, ±5 a minute: ATR(14, M5) is exactly 10 until the trigger's bar. Every read ends with the next
 * day's 01:00 minute — MetaTrader printed past the day's end, so its bars are final.
 */
const DAY = Date.UTC(2026, 9, 6) / 1000
const END = DAY + DAY_SECONDS
const at = (hour: number, minute: number): number => DAY + hour * 3600 + minute * 60
const bar = (time: number, open: number, high: number, low: number, close: number): OhlcBar => ({ time, open, high, low, close })
const calm = (from: number, to: number, price: number): OhlcBar[] => {
  const bars: OhlcBar[] = []
  for (let time = from; time < to; time += 60) bars.push(bar(time, price, price + 5, price - 5, price))
  return bars
}
const LONG: OutcomePlan = { direction: 'LONG', entry_scaled: 1000, stop_scaled: 900, level_scaled: 1000 }
const SHORT: OutcomePlan = { direction: 'SHORT', entry_scaled: 1000, stop_scaled: 1100, level_scaled: 1000 }
const SAVED = at(12, 0) + 30
/** The minute that held the entry and closed above it. */
const ENTERED = bar(at(12, 6), 990, 1005, 985, 1003)
/** The next day's first minute, still forming: proof the day is over and its bars final. */
const NEXT = bar(END + 3600, 950, 950, 950, 950)
const byTime = (bars: readonly OhlcBar[]): OhlcBar[] => [...bars].sort((one, other) => one.time - other.time)
const unproven = (...after: readonly OhlcBar[]): OhlcBar[] => byTime([...calm(at(10, 0), at(12, 5), 950), ...after])
const read = (...after: readonly OhlcBar[]): OhlcBar[] => byTime([...unproven(...after), NEXT])

function stampOf(m1: readonly OhlcBar[], plan: OutcomePlan = LONG, asOf = SAVED): OutcomeReading {
  return outcomeOf({ plan, asOf, m1 })
}
const stamped = (brk_outcome: string, decidedAt: number, mfe: number | null) => ({ state: 'stamp', stamp: { brk_outcome, decidedAt, brk_mfe_r_hundredths: mfe } })

describe('the four verdicts', () => {
  it.each([
    ['NO_TRIGGER: the entry never reached before the day\'s end', read(), LONG, stamped('NO_TRIGGER', END, null)],
    ['FOLLOWED: the mark, the stop untouched', read(ENTERED, bar(at(12, 8), 1003, 1160, 1000, 1150)), LONG, stamped('FOLLOWED', at(12, 8), 160)],
    ['FAILED: the trigger\'s own bar closed back under the level', read(bar(at(12, 6), 990, 1010, 985, 995)), LONG, stamped('FAILED', at(12, 10), 0)],
    ['STOPPED: the stop first, outside the fail window', read(ENTERED, bar(at(12, 11), 1005, 1040, 1004, 1010), bar(at(12, 21), 1000, 1002, 895, 900)), LONG, stamped('STOPPED', at(12, 21), 40)],
    ['STOPPED: neither in the window — did not follow through (R1)', read(ENTERED, ...calm(at(12, 30), at(13, 0), 1050)), LONG, stamped('STOPPED', at(14, 5), 55)],
    ['the minute that held the entry counts its stop — no best move after it', read(bar(at(12, 6), 990, 1005, 895, 1001), bar(at(12, 30), 1001, 1300, 1001, 1290)), LONG, stamped('STOPPED', at(12, 6), 0)],
    ['the minute that held the entry never counts its mark', read(bar(at(12, 6), 990, 1160, 985, 1003)), LONG, stamped('STOPPED', at(14, 5), 0)],
    ['a gap through the entry is in at its open and judged whole', read(bar(at(12, 6), 1020, 1030, 1015, 1025)), LONG, stamped('STOPPED', at(14, 5), 30)],
    ['a gap through to the mark is FOLLOWED in that minute', read(bar(at(12, 6), 1020, 1160, 1015, 1150)), LONG, stamped('FOLLOWED', at(12, 6), 160)],
    ['SHORT, mirrored', read(bar(at(12, 6), 990, 1005, 985, 995), bar(at(12, 8), 995, 996, 845, 850)), SHORT, stamped('FOLLOWED', at(12, 8), 155)],
    ['SHORT: the minute that held the entry counts its stop — no best move after it', read(bar(at(12, 6), 990, 1105, 985, 999), bar(at(12, 30), 999, 999, 700, 710)), SHORT, stamped('STOPPED', at(12, 6), 0)],
  ])('%s', (_name, m1, plan, expected) => {
    expect(stampOf(m1, plan)).toMatchObject(expected)
  })
})

describe('where price started: where it was when he saved (the owner\'s ruling on S2)', () => {
  it('sees a break in the rest of the save minute: the first minute after it, already beyond, was in at its open', () => {
    const m1 = byTime([...calm(at(10, 0), at(12, 0), 950), bar(at(12, 0), 990, 1007, 990, 1005), bar(at(12, 1), 1005, 1020, 1004, 1015), bar(at(12, 3), 1015, 1160, 1012, 1150), NEXT])
    expect(stampOf(m1)).toMatchObject(stamped('FOLLOWED', at(12, 3), 160))
  })

  it('sees the open gap across the entry after a plan saved in the daily break', () => {
    const m1 = byTime([...calm(DAY - 3600, DAY, 950), bar(at(1, 0), 1010, 1020, 1008, 1015), bar(at(1, 2), 1015, 1160, 1015, 1150), NEXT])
    expect(stampOf(m1, LONG, at(0, 30))).toMatchObject(stamped('FOLLOWED', at(1, 2), 160))
  })

  it('takes the first minute\'s side when price stood exactly at the entry when he saved', () => {
    const m1 = byTime([...calm(at(10, 0), at(11, 59), 950), bar(at(11, 59), 995, 1000, 990, 1000), bar(at(12, 1), 1005, 1020, 1004, 1015), NEXT])
    expect(stampOf(m1)).toMatchObject(stamped('NO_TRIGGER', END, null))
  })
})

describe('which verdict wins', () => {
  it('FAILED over STOPPED: the stop and a failing close in the same window', () => {
    expect(stampOf(read(ENTERED, bar(at(12, 7), 1003, 1004, 890, 950)))).toMatchObject(stamped('FAILED', at(12, 10), 0))
  })

  it('FOLLOWED when the mark came before the failing close (R5) — FAILED when the close came first', () => {
    expect(stampOf(read(ENTERED, bar(at(12, 11), 1003, 1160, 1003, 1100), bar(at(12, 16), 1100, 1100, 985, 990)))).toMatchObject(stamped('FOLLOWED', at(12, 11), 160))
    expect(stampOf(read(bar(at(12, 6), 990, 1010, 985, 995), bar(at(12, 11), 995, 1160, 995, 1100)))).toMatchObject(stamped('FAILED', at(12, 10), 160))
  })

  it('STOPPED, never FOLLOWED, when the stop came before the mark', () => {
    expect(stampOf(read(ENTERED, bar(at(12, 11), 1003, 1004, 895, 1001), bar(at(12, 21), 1001, 1160, 1001, 1150)))).toMatchObject(stamped('STOPPED', at(12, 11), 0))
  })

  it('reads one M5 bar holding both levels from its minutes — and a minute holding both as the stop (R3)', () => {
    expect(stampOf(read(ENTERED, bar(at(12, 11), 1003, 1160, 1003, 1150), bar(at(12, 13), 1150, 1150, 895, 1010)))).toMatchObject(stamped('FOLLOWED', at(12, 11), 160))
    expect(stampOf(read(ENTERED, bar(at(12, 11), 1000, 1160, 895, 1050)))).toMatchObject(stamped('STOPPED', at(12, 11), 0))
  })
})

describe('the windows, and never a bar beyond them (AMENDMENT A)', () => {
  it('follows for 24 bars, the trigger\'s the first: the mark in bar 24 is FOLLOWED, in bar 25 it is not', () => {
    expect(stampOf(read(ENTERED, bar(at(14, 4), 1003, 1160, 1003, 1150)))).toMatchObject(stamped('FOLLOWED', at(14, 4), 160))
    expect(stampOf(read(ENTERED, bar(at(14, 5), 1003, 1160, 1003, 1150)))).toMatchObject(stamped('STOPPED', at(14, 5), 0))
  })

  it('fails within 3 bars, the trigger\'s the first: a close back through in bar 3 is FAILED, in bar 4 it is not', () => {
    expect(stampOf(read(ENTERED, bar(at(12, 16), 1003, 1004, 985, 990)))).toMatchObject(stamped('FAILED', at(12, 20), 4))
    expect(stampOf(read(ENTERED, bar(at(12, 21), 1003, 1004, 985, 990)))).toMatchObject(stamped('STOPPED', at(14, 5), 4))
    expect(stampOf(read(ENTERED, bar(at(12, 11), 1003, 1004, 990, 1000)))).toMatchObject(stamped('STOPPED', at(14, 5), 4)) // at the level is not through
  })

  it('stops following at the broker day\'s end (R4) — the next day\'s mark is not this plan\'s', () => {
    const m1 = [...calm(at(22, 0), at(23, 5), 950), bar(at(23, 41), 990, 1005, 985, 1003), bar(END + 300, 1003, 1200, 1003, 1150)]
    expect(stampOf(m1, LONG, at(23, 0) + 30)).toMatchObject(stamped('STOPPED', END, 0))
  })

  it('never reads the minute that opens the next day: an entry first reached there is NO_TRIGGER', () => {
    expect(stampOf(read(bar(END, 990, 1005, 985, 1003)))).toMatchObject(stamped('NO_TRIGGER', END, null))
  })

  it('waits until MetaTrader has printed past the day\'s end — never a quiet clock (the owner\'s ruling on M1)', () => {
    expect(stampOf(unproven())).toEqual({ state: 'wait' }) // a shut market and a cache with a hole look the same
    expect(stampOf(unproven(bar(END, 950, 950, 950, 950)))).toMatchObject(stamped('NO_TRIGGER', END, null)) // the minute forming
    expect(stampOf([])).toEqual({ state: 'wait' }) // no bars at all is never a verdict
  })

  it('waits for a read that starts after the save — a history cut short, never a later start', () => {
    expect(stampOf(byTime([bar(at(12, 1), 950, 955, 945, 950), ENTERED, NEXT]))).toEqual({ state: 'wait' })
  })
})

describe('the figures beside the verdict', () => {
  it('takes ATR from the M5 bars closed by the decision — the trigger\'s bar, still open, is not one', () => {
    const reading = stampOf(read(ENTERED, bar(at(12, 8), 1003, 1160, 1000, 1150)))
    expect(reading).toMatchObject({ stamp: { brk_atr_at_stamp_scaled: 10 } })
  })

  it('measures the best move to the stop\'s minute, which gives its fill alone', () => {
    const m1 = read(ENTERED, bar(at(12, 9), 1003, 1120, 1003, 1100), bar(at(12, 30), 1100, 1180, 895, 900))
    expect(stampOf(m1)).toMatchObject(stamped('STOPPED', at(12, 30), 120))
  })

  it('truncates the best move, so a plan short of the mark never reads 1.50R', () => {
    const wide: OutcomePlan = { ...LONG, stop_scaled: 700 } // R = 300, the mark 1450: 449 is 1.4966R
    expect(stampOf(read(ENTERED, bar(at(12, 11), 1003, 1449, 1003, 1400)), wide)).toMatchObject(stamped('STOPPED', at(14, 5), 149))
  })

  it.each([
    ['no stop', { ...LONG, stop_scaled: null }],
    ['a stop on the wrong side', { ...LONG, stop_scaled: 1000 }],
    ['no direction', { ...LONG, direction: null }],
  ])('stamps nothing for a plan with %s — no R, nothing guessed', (_name, plan) => {
    expect(stampOf(read(ENTERED), plan)).toEqual({ state: 'never' })
  })
})
