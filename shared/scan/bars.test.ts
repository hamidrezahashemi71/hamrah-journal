import { describe, expect, it } from 'vitest'

import { bracketed, closedOf, formingOf, mergeWindow, settledOf, windowStartOf, type ScanBar } from './bars.ts'

/**
 * **The snapshot's M1 window** (SCAN-1, D-1193; the plan's §4.3, §8). Red-proofs, each against this file alone: `closedOf`
 * taking the read's last bar; the window from the calendar day before; the overlap compared one way; `settledOf` comparing
 * whole windows, or settling at 59 s.
 */
const minute = (stamp: string): number => Date.parse(`${stamp.replace(' ', 'T')}:00Z`) / 1000
const bar = (stamp: string, close = 368_100): ScanBar => ({ time: minute(stamp), open: close - 10, high: close + 20, low: close - 30, close })
const bars = (day: string, from: number, to: number): ScanBar[] =>
  Array.from({ length: to - from + 1 }, (_, index) => bar(`${day} 12:${String(from + index).padStart(2, '0')}`, 368_000 + from + index))

describe('the window', () => {
  it.each([
    ['a Wednesday', '2026-12-09', '2026-12-08'], ['a Tuesday', '2026-12-08', '2026-12-07'],
    ['a Monday — Friday, never the Sunday before', '2026-12-07', '2026-12-04'],
    ['a Sunday', '2026-12-06', '2026-12-04'], ['a Saturday', '2026-12-05', '2026-12-04'],
  ])('on %s begins at 00:00 of the previous market day', (_name, day, previous) => {
    expect(windowStartOf(day)).toBe(minute(`${previous} 00:00`))
  })
})

describe('closed bars', () => {
  it('never the read’s last bar, even when its minute has ended (R4) — it is the forming bar', () => {
    const read = bars('2026-12-09', 7, 11)
    expect(closedOf(read, minute('2026-12-09 12:13')).map((one) => one.time)).toEqual(bars('2026-12-09', 7, 10).map((one) => one.time))
    expect(formingOf(read)).toEqual(read.at(-1))
  })

  it('never a bar whose minute had not ended when the look began', () => {
    const read = bars('2026-12-09', 7, 12)
    expect(closedOf(read, minute('2026-12-09 12:11') + 30).map((one) => one.time)).toEqual(bars('2026-12-09', 7, 10).map((one) => one.time))
  })

  it('a read of one bar, or none, holds no closed bar', () => {
    expect(closedOf([bar('2026-12-09 12:11')], minute('2026-12-09 12:20'))).toEqual([])
    expect(closedOf([], minute('2026-12-09 12:20'))).toEqual([])
    expect(formingOf([])).toBeNull()
  })
})

describe('a small read merged into the held window', () => {
  const held = bars('2026-12-09', 0, 10)
  const start = minute('2026-12-08 00:00')

  it('adds the minutes after the window’s last, when the overlap agrees both ways', () => {
    expect(mergeWindow(held, bars('2026-12-09', 1, 12), start)).toEqual({ state: 'merged', bars: bars('2026-12-09', 0, 12) })
  })

  it('is moved when a bar of the overlap differs', () => {
    const read = bars('2026-12-09', 1, 12).map((one, index) => (index === 3 ? { ...one, close: one.close + 1 } : one))
    expect(mergeWindow(held, read, start)).toEqual({ state: 'moved', reason: 'DIFFERS' })
  })

  it('is moved when a held minute is missing from the read', () => {
    const read = bars('2026-12-09', 1, 12).filter((_, index) => index !== 4)
    expect(mergeWindow(held, read, start)).toEqual({ state: 'moved', reason: 'HELD_MISSING' })
  })

  it('is moved when the read holds a minute the window lacks', () => {
    const gappy = held.filter((_, index) => index !== 6)
    expect(mergeWindow(gappy, bars('2026-12-09', 1, 12), start)).toEqual({ state: 'moved', reason: 'READ_MISSING' })
  })

  it('is moved with no overlap, and on a jump of more than three minutes inside a broker day', () => {
    expect(mergeWindow(held, bars('2026-12-09', 11, 14), start)).toEqual({ state: 'moved', reason: 'NO_OVERLAP' })
    expect(mergeWindow(held, [...bars('2026-12-09', 8, 10), bar('2026-12-09 12:14')], start)).toEqual({ state: 'moved', reason: 'JUMP' })
    expect(mergeWindow(held, [...bars('2026-12-09', 8, 10), bar('2026-12-09 12:13')], start).state).toBe('merged')
  })

  it('merges across the day’s turn, and drops what fell before the window', () => {
    const evening = [bar('2026-12-08 23:57'), bar('2026-12-08 23:58')]
    expect(mergeWindow(evening, [bar('2026-12-08 23:58'), bar('2026-12-09 01:00')], start)).toEqual({ state: 'merged', bars: [...evening, bar('2026-12-09 01:00')] })
    expect(mergeWindow([bar('2026-12-07 23:59'), ...evening], evening, start)).toEqual({ state: 'merged', bars: evening })
  })
})

describe('settled: two full reads 60 to 119 seconds apart, equal over the first’s closed range', () => {
  const first = { atMs: 1_000_000, closed: bars('2026-12-09', 0, 10) }
  // The market moved on: the second read closes one more minute, which is never a difference.
  const later = (ms: number, closed: readonly ScanBar[] = bars('2026-12-09', 0, 11)) => ({ atMs: first.atMs + ms, closed })

  it('settles at 60 s and at 119 s, the market having moved on', () => {
    expect(settledOf(first, later(60_000))).toBe(true)
    expect(settledOf(first, later(119_999))).toBe(true)
  })

  it('never at 59 s, nor at 120 s', () => {
    expect(settledOf(first, later(59_999))).toBe(false)
    expect(settledOf(first, later(120_000))).toBe(false)
  })

  it('never when a bar of the first’s range differs, is missing, or is added inside it', () => {
    expect(settledOf(first, later(60_000, bars('2026-12-09', 0, 11).map((one, index) => (index === 5 ? { ...one, high: one.high + 1 } : one))))).toBe(false)
    expect(settledOf(first, later(60_000, bars('2026-12-09', 0, 11).filter((_, index) => index !== 5)))).toBe(false)
    expect(settledOf({ ...first, closed: first.closed.filter((_, index) => index !== 5) }, later(60_000))).toBe(false)
    expect(settledOf({ atMs: 0, closed: [] }, later(60_000))).toBe(false)
  })
})

describe('whose bars: every read bracketed by two quotes', () => {
  const quote = { account_login: 53_270_668, server: 'Alpari-MT5', price_scale: 100 }

  it('accepts the watched login on one server, at the instrument’s scale', () => {
    expect(bracketed(quote, quote, 53_270_668, 100, 100)).toEqual({ ok: true })
  })

  it('refuses another login before or after, another server between them, or another scale', () => {
    expect(bracketed({ ...quote, account_login: 1 }, quote, 53_270_668, 100, 100)).toEqual({ ok: false, reason: 'OTHER_LOGIN' })
    expect(bracketed(quote, { ...quote, account_login: 1 }, 53_270_668, 100, 100)).toEqual({ ok: false, reason: 'OTHER_LOGIN' })
    expect(bracketed(quote, { ...quote, server: 'Other' }, 53_270_668, 100, 100)).toEqual({ ok: false, reason: 'OTHER_LOGIN' })
    expect(bracketed(quote, quote, 53_270_668, 1000, 100)).toEqual({ ok: false, reason: 'SCALE' })
    expect(bracketed(quote, { ...quote, price_scale: 1000 }, 53_270_668, 100, 100)).toEqual({ ok: false, reason: 'SCALE' })
  })
})
