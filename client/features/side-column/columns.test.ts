import { describe, expect, it } from 'vitest'

import { columnsPlan, toggled, type ColumnsPlan, type DayColumn } from './columns.ts'

/**
 * **The day page's three columns for the columns he hid, at a width** (COL-HIDE-1, D-1205). The width is the room beside
 * the rail: 1280 with the rail put away, 1120 with it at 1280, 740 at 900, 600 at 760; a phone at 390. The screen is
 * `e2e/col-hide.spec.ts`'s. Red-proofs, against this file alone: the last column he left shown allowed to hide; a stored
 * choice drawn where the width rule hides it (a phone); the drawn columns not taking the freed width (the day kept at 600).
 */
const SIZES = { day: 600, room: 280, strip: 32 }
const hiding = (...columns: DayColumn[]): ReadonlySet<DayColumn> => new Set(columns)
const plan = (hidden: ReadonlySet<DayColumn>, width: number, phone = false): ColumnsPlan => columnsPlan(hidden, width, phone, SIZES)
/** The day's width where it is drawn: what the columns around it leave. */
const dayWidth = (one: ColumnsPlan, width: number): number => width - (one.around?.start ?? 0) - (one.around?.end ?? 0)

const TODAY: ColumnsPlan = {
  applied: false, offered: true, allows: { clock: true, day: true, side: true }, strips: [], around: null,
  canHide: { clock: true, day: true, side: true },
}

describe('nothing hidden', () => {
  it('is today’s page at every width: no rule of his, the width alone deciding — and the controls offered', () => {
    for (const width of [1280, 1120, 740, 600]) expect(plan(hiding(), width), String(width)).toEqual(TODAY)
  })

  it('and all three hidden, which his presses never store, reads as nothing hidden', () => {
    expect(plan(hiding('clock', 'day', 'side'), 1120)).toEqual(TODAY)
  })
})

describe('on a phone', () => {
  it('the day alone, as today: no control, no strip, whatever he chose — kept, not applied', () => {
    for (const hidden of [hiding(), hiding('day'), hiding('side'), hiding('clock', 'day')]) {
      const one = plan(hidden, 390, true)
      expect(one.applied).toBe(false)
      expect(one.offered).toBe(false)
      expect(one.strips).toEqual([])
      expect(one.canHide).toEqual({ clock: false, day: false, side: false })
    }
  })
})

describe('a column he hid', () => {
  it('at 1280, the rail away: the side hidden — the clock keeps its room, the day takes the rest, the side a strip', () => {
    const one = plan(hiding('side'), 1280)
    expect(one).toMatchObject({ applied: true, offered: true, allows: { clock: true, day: true, side: false }, strips: ['side'], around: { start: 280, end: 32 } })
    expect(dayWidth(one, 1280)).toBe(968)
  })

  it('at 1280 with the rail: the day hidden — the clock and the side share the whole width either side of its strip', () => {
    const one = plan(hiding('day'), 1120)
    expect(one).toMatchObject({ allows: { clock: true, day: false, side: true }, strips: ['day'], around: { start: 544, end: 544 } })
    expect(plan(hiding('day', 'clock'), 1120)).toMatchObject({ allows: { clock: false, day: false, side: true }, strips: ['clock', 'day'], around: { start: 32, end: 1056 } })
  })

  it('at 1280 with the rail: the clock hidden — the day and the side, the day past its old maximum', () => {
    const one = plan(hiding('clock'), 1120)
    expect(one).toMatchObject({ allows: { clock: false, day: true, side: true }, strips: ['clock'], around: { start: 32, end: 280 } })
    expect(dayWidth(one, 1120)).toBe(808)
  })

  it('at 900 and 760 with the rail: the day hidden gives the clock and the side; a side beside the day has no room', () => {
    expect(plan(hiding('day'), 740)).toMatchObject({ allows: { clock: true, day: false, side: true }, around: { start: 354, end: 354 } })
    expect(plan(hiding('day'), 600)).toMatchObject({ allows: { clock: true, day: false, side: true }, around: { start: 284, end: 284 } })
    const narrow = plan(hiding('clock'), 740)
    expect(narrow).toMatchObject({ applied: true, allows: { clock: false, day: true, side: false }, strips: ['clock'], around: { start: 32, end: 0 } })
    expect(dayWidth(narrow, 740)).toBe(708)
  })

  it('never draws a column without its room: where what he left shown cannot be drawn, the page is today’s, nothing offered', () => {
    // 740 at 900 with the rail: the day and the side need 880 — the side stays undrawn, and leaves no strip (it is not his).
    expect(plan(hiding('clock'), 740).allows.side).toBe(false)
    expect(plan(hiding('clock'), 740).strips).toEqual(['clock'])
    // 580: the clock and the side need 280 each beside the day's strip.
    expect(plan(hiding('day'), 580)).toEqual({ ...TODAY, offered: false, canHide: { clock: false, day: false, side: false } })
  })

  it('the drawn columns take the freed width: the day is never held at its old 600 while something is hidden', () => {
    for (const [hidden, width] of [[hiding('side'), 1280], [hiding('clock'), 1120], [hiding('clock', 'side'), 1120]] as const) {
      expect(dayWidth(plan(hidden, width), width), `${[...hidden].join('+')} at ${String(width)}`).toBeGreaterThan(600)
    }
    expect(dayWidth(plan(hiding('clock', 'side'), 1120), 1120)).toBe(1056)
  })
})

describe('the last column he left shown', () => {
  it('cannot be hidden: its control is disabled, and a press changes nothing', () => {
    expect(plan(hiding('clock', 'side'), 1120).canHide).toEqual({ clock: false, day: false, side: false })
    expect(plan(hiding('day', 'side'), 1120).canHide).toEqual({ clock: false, day: false, side: false })
    expect(plan(hiding('side'), 1280).canHide).toEqual({ clock: true, day: true, side: false })
    expect(toggled(hiding('clock', 'side'), 'day')).toEqual(hiding('clock', 'side'))
    expect(toggled(hiding('clock', 'side'), 'side')).toEqual(hiding('clock'))
    expect(toggled(hiding(), 'day')).toEqual(hiding('day'))
  })
})
