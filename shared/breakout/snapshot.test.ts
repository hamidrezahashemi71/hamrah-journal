import { describe, expect, it } from 'vitest'

import { NO_FIGURES, type BreakoutFigures } from '../schemas/breakout.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { rowsAt, rowsWhenReady } from './rules.ts'
import { breakoutOf, type BreakoutInput } from './snapshot.ts'

/**
 * **A snapshot as a whole** (D-867): R4's one-bar shift for every bar figure, R3's scale-and-shift, and each missing
 * input leaving its own figures NULL and no other.
 *
 * The series: 130 calm M5 rows of range 600 (true range 600), a swing high of B+2000 at row 127 — confirmed only by row
 * 129 — and row 129 a LONG spike: range 1350 against a prior mean of 770 (1.5× is 1155), body 900 (67 %). The moment
 * is row 129's close.
 */
const B = 4_000_000
const T0 = Date.UTC(2026, 9, 6, 2, 0) / 1000
const row = (index: number, open: number, high: number, low: number, close: number): OhlcBar => ({ time: T0 + index * 300, open: B + open, high: B + high, low: B + low, close: B + close })
function series(): OhlcBar[] {
  const rows = Array.from({ length: 130 }, (_, index) => row(index, 0, 300, -300, index % 2 === 0 ? 100 : -100))
  rows[127] = row(127, 0, 2000, -300, 100)
  rows[129] = row(129, -200, 1100, -250, 700)
  return rows
}
const end = (rows: readonly OhlcBar[]): number => (rows.at(-1)?.time ?? 0) + 300
const plan = (rows: readonly OhlcBar[] | null, over: Partial<BreakoutInput> = {}): BreakoutFigures => breakoutOf({
  card: { direction: 'LONG', entry_scaled: B + 700, stop_scaled: B - 300 }, barrier: { from: 'PLAN_ENTRY', entry: B + 700 }, rows, asOf: rows === null ? T0 : end(rows), newsMinutes: -45, ...over,
})
const trade = (rows: readonly OhlcBar[]): BreakoutFigures => breakoutOf({ card: { direction: 'LONG', entry_scaled: B + 1990, stop_scaled: B + 1000 }, barrier: { from: 'SWING' }, rows, asOf: end(rows), newsMinutes: null })

describe('R4: one bar earlier changes every bar figure', () => {
  const now = plan(series())
  const earlier = plan(series().slice(0, -1))

  it('reads the series as worked out', () => {
    expect(now).toMatchObject({ brk_level_source: 'PLAN_ENTRY', brk_level_scaled: B + 700, brk_touch_count: 2, brk_approach: 'SPIKE', brk_bar_body_bp: 6666, brk_room_r_hundredths: 130, brk_news_minutes: -45 })
  })

  it.each(['brk_touch_count', 'brk_compression_bp', 'brk_overlap_bp', 'brk_approach', 'brk_bar_body_bp', 'brk_bar_size_bp', 'brk_room_r_hundredths', 'brk_atr_scaled'] as const)('%s', (figure) => {
    expect(earlier[figure]).not.toEqual(now[figure])
  })

  it('a swing level — confirmed by the last row — is gone one row earlier', () => {
    expect(trade(series())).toMatchObject({ brk_level_source: 'SWING', brk_level_scaled: B + 2000 })
    expect(trade(series().slice(0, -1))).toMatchObject({ brk_level_source: 'NONE', brk_level_scaled: null })
  })

  it('a bar is used from its close to the second, never before — and never while MetaTrader is still forming it', () => {
    const m1 = Array.from({ length: 20 }, (_, index): OhlcBar => ({ time: T0 + index * 60, open: B, high: B + index, low: B - index, close: B }))
    expect(rowsAt(m1, T0 + 600)?.map((bar) => bar.time)).toEqual([T0, T0 + 300])
    expect(rowsAt(m1, T0 + 599)?.map((bar) => bar.time)).toEqual([T0])
    // The clock says T0 + 900 has ended; but the last minute read is inside that bucket, so it is not settled.
    expect(rowsAt(m1.slice(0, 15), T0 + 900)?.map((bar) => bar.time)).toEqual([T0, T0 + 300])
  })

  it('waits — never freezes early — until MetaTrader has printed past the bar that closed at the moment (D-872)', () => {
    const m1 = Array.from({ length: 10 }, (_, index): OhlcBar => ({ time: T0 + index * 60, open: B, high: B + index, low: B - index, close: B }))
    const asOf = T0 + 600 + 1 // saved a second after the 10-minute bar boundary
    expect(rowsWhenReady(m1, asOf)).toEqual({ state: 'wait' }) // the 10:05 bucket's last minute is the last read
    const printed = [...m1, { time: T0 + 600, open: B, high: B, low: B, close: B }]
    expect(rowsWhenReady(printed, asOf)).toEqual({ state: 'ready', rows: rowsAt(printed, asOf) })
    expect((rowsAt(printed, asOf) ?? []).map((bar) => bar.time)).toEqual([T0, T0 + 300])
  })

  it('never reads by a quiet clock — a shut market waits for the reopen\'s first print, whatever the hour (D-880)', () => {
    const m1 = Array.from({ length: 10 }, (_, index): OhlcBar => ({ time: T0 + index * 60, open: B, high: B + index, low: B - index, close: B }))
    const asOf = T0 + 600 + 1
    // Nothing printed after the moment — a quarter hour, or three days, by the clock: a shut market and a holed cache
    // look the same, so neither is read. The rule takes no clock at all.
    expect(rowsWhenReady(m1, asOf)).toEqual({ state: 'wait' })
    expect(rowsWhenReady([], asOf)).toEqual({ state: 'wait' })
    // The reopen's first minute, an hour later: the last bucket is settled — and its rows are what the moment saw.
    const reopened = [...m1, { time: T0 + 4200, open: B, high: B, low: B, close: B }]
    const ready = rowsWhenReady(reopened, asOf)
    expect(ready.state === 'ready' ? ready.rows?.map((bar) => bar.time) : 'wait').toEqual([T0, T0 + 300])
    // A save deep into the break: once the reopen prints, no bar ended in the quarter hour before it — no window, NULL.
    expect(rowsWhenReady(reopened, T0 + 600 + 901 + 300)).toEqual({ state: 'ready', rows: null })
  })

  it('reads no window when no bar ended in the quarter hour before the moment', () => {
    const m1 = Array.from({ length: 11 }, (_, index): OhlcBar => ({ time: T0 + index * 60, open: B, high: B + 1, low: B - 1, close: B }))
    // The last row read whole is T0 + 300, which closed at T0 + 600.
    expect(rowsAt(m1, T0 + 600 + 900)).not.toBeNull()
    expect(rowsAt(m1, T0 + 600 + 901)).toBeNull()
  })
})

describe('R3: no price constant — scaled ×3 and moved, every ratio and count is the same', () => {
  it('holds every figure but the prices themselves', () => {
    const moved = series().map((bar) => ({ time: bar.time, open: 3 * bar.open + 1_000_000, high: 3 * bar.high + 1_000_000, low: 3 * bar.low + 1_000_000, close: 3 * bar.close + 1_000_000 }))
    const scaled = (price: number): number => 3 * price + 1_000_000
    const before = plan(series())
    const after = plan(moved, { card: { direction: 'LONG', entry_scaled: scaled(B + 700), stop_scaled: scaled(B - 300) }, barrier: { from: 'PLAN_ENTRY', entry: scaled(B + 700) } })
    const { brk_level_scaled: level, brk_atr_scaled: atr, ...ratios } = after
    const { brk_level_scaled: levelBefore, brk_atr_scaled: atrBefore, ...ratiosBefore } = before
    expect(ratios).toEqual(ratiosBefore)
    expect(level).toBe(scaled(levelBefore ?? 0))
    expect(Math.abs((atr ?? 0) - 3 * (atrBefore ?? 0))).toBeLessThanOrEqual(1)
  })
})

describe('each missing input leaves its own figures NULL, and no other', () => {
  it('no window: every bar figure NULL, the session and the news kept, a plan\'s entry still its level', () => {
    expect(plan(null, { asOf: T0 + 3600 })).toEqual({ ...NO_FIGURES, brk_level_source: 'PLAN_ENTRY', brk_level_scaled: B + 700, brk_session: 'ASIA', brk_news_minutes: -45 })
  })

  it('fewer than 120 rows: touches, room and a swing unknown; the rest read', () => {
    const short = series().slice(-100)
    expect(plan(short)).toMatchObject({ brk_touch_count: null, brk_room_r_hundredths: null, brk_level_scaled: B + 700, brk_approach: 'SPIKE' })
    expect(trade(short)).toMatchObject({ brk_level_source: null, brk_level_scaled: null })
  })

  it('fewer than 14 rows: ATR and every ratio to it unknown', () => {
    expect(plan(series().slice(-13))).toMatchObject({ brk_atr_scaled: null, brk_compression_bp: null, brk_bar_size_bp: null, brk_touch_count: null, brk_approach: 'SPIKE' })
  })

  it('no direction: the approach and the signed body unknown', () => {
    expect(plan(series(), { card: { direction: null, entry_scaled: B + 700, stop_scaled: B - 300 } })).toMatchObject({ brk_approach: null, brk_bar_body_bp: null, brk_room_r_hundredths: null, brk_compression_bp: expect.any(Number) as number })
  })

  it('no stop: the room unknown', () => {
    expect(plan(series(), { card: { direction: 'LONG', entry_scaled: B + 700, stop_scaled: null } }).brk_room_r_hundredths).toBeNull()
  })

  it('an ATR under half a tick is no price: NULL — while the ratios to its exact sum stand (D-875)', () => {
    const quiet = Array.from({ length: 130 }, (_, index) => row(index, 0, index % 3 === 0 ? 1 : 0, 0, 0))
    expect(plan(quiet)).toMatchObject({ brk_atr_scaled: null, brk_compression_bp: expect.any(Number) as number })
  })

  it('a market that never moved: no ATR, so no ratio — and no body on a bar with no range', () => {
    const still = Array.from({ length: 130 }, (_, index) => row(index, 0, 0, 0, 0))
    expect(plan(still)).toMatchObject({ brk_atr_scaled: null, brk_compression_bp: null, brk_bar_size_bp: null, brk_bar_body_bp: null, brk_touch_count: null })
  })
})
