import { describe, expect, it } from 'vitest'

import { fitActions } from './actionFit.ts'

/** A plan's row: «ثبت معامله» (0), «این پلن را کنار گذاشتم» (2), 🔔 (2), Edit (1), Delete (1). */
const PLAN = [
  { width: 80, priority: 0 },
  { width: 140, priority: 2 },
  { width: 28, priority: 2 },
  { width: 50, priority: 1 },
  { width: 40, priority: 1 },
]

describe('which actions stay on the header (WRAP-3-LIVE item 3)', () => {
  it('keeps every action inline when the room holds them all', () => {
    expect(fitActions(PLAN, 1_000, 4)).toEqual([true, true, true, true, true])
  })

  it('keeps «ثبت معامله» first, then Edit and Delete, and sends the rest to «…»', () => {
    expect(fitActions(PLAN, 80 + 4 + 50 + 4 + 40, 4)).toEqual([true, false, false, true, true])
  })

  it('lets a smaller later action take the place a larger one could not', () => {
    expect(fitActions(PLAN, 80 + 4 + 50 + 4 + 40 + 4 + 28, 4)).toEqual([true, false, true, true, true])
  })

  it('keeps «ثبت معامله» whenever anything fits at all', () => {
    expect(fitActions(PLAN, 90, 4)).toEqual([true, false, false, false, false])
  })

  it('gives an action with nothing to show no place, and no room keeps nothing', () => {
    expect(fitActions([{ width: 0, priority: 0 }, { width: 40, priority: 1 }], 40, 4)).toEqual([false, true])
    expect(fitActions(PLAN, 0, 4)).toEqual([false, false, false, false, false])
  })
})
