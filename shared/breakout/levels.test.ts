import { describe, expect, it } from 'vitest'

import type { OhlcBar } from '../sp2l/bars.ts'
import { levelOf, roomRHundredths, swingsOf, touchCount, windowOf, type Swing } from './levels.ts'

/** **BRK-1's levels at their edges** (the owner's ruling 2, D-868): swings 2 each side and strictly, the ¼-ATR band. */
const B = 4_000_000
const row = (high: number, low: number, index: number): OhlcBar => ({ time: index * 300, open: B, high: B + high, low: B + low, close: B })
const calm = (n: number, from = 0): OhlcBar[] => Array.from({ length: n }, (_, index) => row(300, -300, from + index))

describe('a swing beats the 2 rows on each side, strictly — known only from the 2nd later row\'s close (R4)', () => {
  it('finds a peak and a trough', () => {
    const rows = [...calm(2), row(900, -300, 2), ...calm(2, 3), row(300, -900, 5), ...calm(2, 6)]
    expect(swingsOf(rows)).toEqual([{ side: 'HIGH', price: B + 900, index: 2 }, { side: 'LOW', price: B - 900, index: 5 }])
  })

  it('is no swing when a neighbour only equals it', () => {
    expect(swingsOf([...calm(2), row(900, -300, 2), row(900, -300, 3), ...calm(2, 4)])).toEqual([])
  })

  it('is not yet a swing until its second later row is there — one row more and it is', () => {
    const before = [...calm(2), row(900, -300, 2), ...calm(1, 3)]
    expect(swingsOf(before)).toEqual([])
    expect(swingsOf([...before, ...calm(1, 4)])).toHaveLength(1)
  })

  it('looks only in the last 120 rows, and in none when fewer are there', () => {
    expect(windowOf(calm(119))).toBeNull()
    expect(windowOf(calm(130))).toHaveLength(120)
  })
})

describe('touches: visits to the level\'s ± ¼ ATR band', () => {
  const atrSum = 56_000 // ATR 4000 → a band of ± 1000; 56 · distance ≤ atrSum
  it('counts a run of rows in the band once, and each return again', () => {
    const rows = [row(1000, 0, 0), row(1500, 500, 1), row(300, -300, 2), row(2000, 1000, 3)]
    expect(touchCount(rows, B + 2000, atrSum)).toBe(2) // rows 0–1 (high 1000 is 1000 below: in), row 3
  })

  it('takes a row exactly at the band\'s edge, and not one tick beyond', () => {
    expect(touchCount([row(1000, 0, 0)], B + 2000, atrSum)).toBe(1)
    expect(touchCount([row(999, 0, 0)], B + 2000, atrSum)).toBe(0)
    expect(touchCount([row(5000, 3000, 0)], B + 2000, atrSum)).toBe(1)
    expect(touchCount([row(5000, 3001, 0)], B + 2000, atrSum)).toBe(0)
  })
})

describe('the level in play', () => {
  const swings: Swing[] = [{ side: 'HIGH', price: 1000, index: 3 }, { side: 'LOW', price: 1060, index: 9 }, { side: 'HIGH', price: 940, index: 7 }]
  it('is a plan\'s own entry, with no bar needed — or NONE with no entry', () => {
    expect(levelOf({ from: 'PLAN_ENTRY', entry: 1234 }, 1234, null, null)).toEqual({ source: 'PLAN_ENTRY', scaled: 1234 })
    expect(levelOf({ from: 'PLAN_ENTRY', entry: null }, null, null, null)).toEqual({ source: 'NONE', scaled: null })
  })

  it('is the nearest swing inside the band for a trade with no plan — the later of two as near', () => {
    expect(levelOf({ from: 'SWING' }, 1000, swings, 56 * 60)).toEqual({ source: 'SWING', scaled: 1000 })
    expect(levelOf({ from: 'SWING' }, 1000, swings.filter((swing) => swing.price !== 1000), 56 * 60)).toEqual({ source: 'SWING', scaled: 1060 })
    expect(levelOf({ from: 'SWING' }, 1000, swings.filter((swing) => swing.price !== 1000), 56 * 59)).toEqual({ source: 'NONE', scaled: null })
  })

  it('is unknown without the window, and NONE without an entry', () => {
    expect(levelOf({ from: 'SWING' }, 1000, null, 56)).toBeNull()
    expect(levelOf({ from: 'SWING' }, null, swings, 56)).toEqual({ source: 'NONE', scaled: null })
  })
})

describe('room: entry to the nearest opposing swing, in R of the card\'s own stop', () => {
  const swings: Swing[] = [{ side: 'HIGH', price: 1300, index: 1 }, { side: 'HIGH', price: 1250, index: 2 }, { side: 'LOW', price: 700, index: 3 }, { side: 'LOW', price: 1200, index: 4 }]
  it('takes the lowest swing high above a LONG and the highest swing low below a SHORT', () => {
    expect(roomRHundredths('LONG', 1000, 900, swings)).toBe(250)
    expect(roomRHundredths('SHORT', 1000, 1100, swings)).toBe(300)
  })

  it('truncates: 250 / 300 → 0.83R', () => {
    expect(roomRHundredths('LONG', 1000, 700, swings)).toBe(83)
  })

  it('is null with no stop, a stop on the entry, or nothing beyond', () => {
    expect(roomRHundredths('LONG', 1000, null, swings)).toBeNull()
    expect(roomRHundredths('LONG', 1000, 1000, swings)).toBeNull()
    expect(roomRHundredths('LONG', 1400, 1300, swings)).toBeNull()
  })
})
