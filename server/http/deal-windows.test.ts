import { describe, expect, it } from 'vitest'

import { dealWindowFor, historyWindowFor, readsTheOpening } from './deal-windows.ts'

/** The windows a read asks MetaTrader for — moved here with them from the fill panel's route test (SYNC-1). */
const DAY = '2026-10-06'

describe('the window', () => {
  it('is his day with a day either side, in whole seconds on the broker’s clock', () => {
    // 1791286533 is the broker's 2026-10-06T11:35:33, so that day's midnight is 1791244800.
    expect(dealWindowFor(DAY)).toEqual({ from: 1_791_244_800 - 86_400, to: 1_791_244_800 + 2 * 86_400 })
  })

  /**
   * 23B-4: a day sync judges the exact-sum rule's opening money only when its read holds the opening day — on that
   * day's tab and the next, whose windows start at or before its broker midnight — and not on any later tab.
   */
  it('reaches the day the account opened on that day’s tab and the next, and on no later one', () => {
    expect(['2026-10-06', '2026-10-07', '2026-10-08'].map((day) => readsTheOpening(dealWindowFor(day), '2026-10-06'))).toEqual([true, true, false])
  })

  it('reads every day since the account opened, from a broker day before it to two days past now', () => {
    const now = new Date(1_791_500_000 * 1000)
    expect(historyWindowFor(DAY, now)).toEqual({ from: 1_791_244_800 - 86_400, to: 1_791_500_000 + 2 * 86_400 })
  })
})
