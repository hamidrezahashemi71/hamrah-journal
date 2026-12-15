import { describe, expect, it } from 'vitest'

import { windowStartOf, type ScanBar } from '../../shared/scan/bars.ts'
import { applyRead, diskDiffers, freshWindow, HOUR_MS, notWatched, OVERLAP_BARS, planRead, refused, waitsToSettle, written, type LookAt, type ScanWindow } from './window.ts'

/**
 * **One login's M1 window between looks** (SCAN-1 commit 4, D-1194; the plan's §4.3) — pure. Wednesday 2026-12-09, the
 * window from Tuesday 00:00 broker; looks a minute apart; a full read first, then small ones from ten bars before the last
 * held; SETTLING becomes WHOLE only by two full reads 60 to 119 s apart that agree (D-878); a failed read forgets the pair.
 */
const DAY = '2026-12-09'
const T0 = Date.UTC(2026, 11, 9, 12, 12, 5) / 1000 // 12:12:05 broker, as MetaTrader encodes it
const MS0 = Date.parse('2026-12-09T13:42:05+03:30')

const at = (minutes: number, day = DAY): LookAt => ({ nowMs: MS0 + minutes * 60_000, brokerNow: T0 + minutes * 60, brokerDay: day })

/** Bars a minute apart over [from, to], each priced from its minute; `shift` moves every price (a revised history). */
function barsOver(from: number, to: number, shift = 0): ScanBar[] {
  const bars: ScanBar[] = []
  for (let time = Math.ceil(from / 60) * 60; time <= to; time += 60) {
    const base = 360_000 + ((time / 60) % 900) + shift
    bars.push({ time, open: base, high: base + 40, low: base - 30, close: base + 10 })
  }
  return bars
}

/** One look: plan its read, answer it with the bars up to the minute forming, apply it. */
function look(window: ScanWindow, when: LookAt, shift = 0): { window: ScanWindow; full: boolean; from: number } {
  const plan = planRead(window, when)
  const forming = Math.floor(when.brokerNow / 60) * 60
  const bars = barsOver(plan.from, Math.min(plan.to, forming), shift)
  return { ...applyRead(window, plan, { ok: true, bars, atMs: when.nowMs + 400 }, when), full: plan.full, from: plan.from }
}

describe('the window', () => {
  it('reads it all first, from 00:00 of the previous market day, and never holds the forming minute', () => {
    const first = look(freshWindow(DAY, []), at(0))
    expect(first.full).toBe(true)
    expect(first.from).toBe(windowStartOf(DAY))
    expect(first.window.state).toBe('SETTLING')
    expect(first.window.held.at(-1)?.time).toBe(Math.floor(T0 / 60) * 60 - 60)
    expect(first.window.held[0]?.time).toBe(windowStartOf(DAY))
    expect(first.window.readAtMs).toBe(MS0 + 400)
  })

  it('settles by a second full read 60 to 119 s later that agrees — and the pair waits for its 60 s', () => {
    const first = look(freshWindow(DAY, []), at(0)).window
    expect(waitsToSettle(first, MS0 + 30_000)).toBe(true)
    expect(waitsToSettle(first, MS0 + 61_000)).toBe(false)
    const second = look(first, at(1))
    expect(second.full).toBe(true)
    expect(second.window.state).toBe('WHOLE')
    // Then small reads, from ten bars before the last held, merged.
    const third = look(second.window, at(2))
    expect(third.full).toBe(false)
    expect(third.from).toBe((second.window.held.at(-1)?.time ?? 0) - OVERLAP_BARS * 60)
    expect(third.window.state).toBe('WHOLE')
    expect(third.window.held.length).toBe(second.window.held.length + 1)
  })

  it('does not settle on a second read that differs, nor on one past 119 s; a failed read forgets the first', () => {
    const first = look(freshWindow(DAY, []), at(0)).window
    expect(look(first, at(1), 5).window.state).toBe('SETTLING')
    const late = { ...first, first: first.first === null ? null : { ...first.first, atMs: first.first.atMs - 70_000 } }
    expect(look(late, at(1)).window.state).toBe('SETTLING')
    const failed = applyRead(first, planRead(first, at(1)), { ok: false }, at(1)).window
    expect(failed.first).toBeNull()
    expect(failed.held).toEqual(first.held)
    expect(look(failed, at(2)).window.state).toBe('SETTLING')
  })

  it('begins a new pair after a pair’s second failed — the window is never left SETTLING all day', () => {
    const first = look(freshWindow(DAY, []), at(0)).window
    const failed = applyRead(first, planRead(first, at(1)), { ok: false }, at(1)).window
    expect(failed).toMatchObject({ state: 'SETTLING', first: null })
    expect(planRead(failed, at(2))).toMatchObject({ full: true, settles: true })
    const begun = look(failed, at(2)).window
    expect(begun.first).not.toBeNull()
    expect(look(begun, at(3)).window.state).toBe('WHOLE')
  })

  it('reads it all again after a gap of more than three minutes, at the day’s turn, every hour, and after a look not watching', () => {
    const whole = look(look(freshWindow(DAY, []), at(0)).window, at(1)).window
    expect(planRead(whole, at(2)).full).toBe(false)
    expect(planRead(whole, at(5)).full).toBe(true)
    expect(planRead(whole, at(2, '2026-12-10')).full).toBe(true)
    expect(planRead({ ...whole, lastFullMs: MS0 + 60_000 - HOUR_MS }, at(2)).full).toBe(true)
    expect(planRead(notWatched(whole), at(2)).settles).toBe(true)
  })

  it('moves on a small read that disagrees with what is held: nothing merged, the next read is full', () => {
    const whole = look(look(freshWindow(DAY, []), at(0)).window, at(1)).window
    const moved = look(whole, at(2), 7).window
    expect(moved.moved).toBe(true)
    expect(moved.held).toEqual(whole.held)
    expect(planRead(moved, at(3)).full).toBe(true)
  })

  it('knows what is on disk: written takes the window, refused keeps the old and says so', () => {
    const one = look(freshWindow(DAY, []), at(0)).window
    expect(diskDiffers(one)).toBe(true)
    const kept = refused(one)
    expect(kept.onDisk).toEqual([])
    expect(kept.writeRefused).toBe(true)
    const done = written(kept)
    expect(done.onDisk).toEqual(one.held)
    expect(done.writeRefused).toBe(false)
    expect(diskDiffers(done)).toBe(false)
    expect(diskDiffers(freshWindow(DAY, null))).toBe(true)
  })
})
