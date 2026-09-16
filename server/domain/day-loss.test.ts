import { describe, expect, it } from 'vitest'

import { dayLoss, type DayLossInput } from './balance.ts'

/**
 * A day's realised result and the balance it started from (14, D-205). **Worked by hand**, from a $10,000.00 opening:
 *
 *   2026-09-15   +250.00                          → start of the 16th: 10,250.00
 *   2026-09-15   −100.00, written 00:20 on the 16th (the New York close, filed under the 15th — the date banner)
 *                                                  → start of the 16th: 10,150.00
 *   2026-09-16   −300.00, −75.50                  → net of the 16th: −375.50
 *   2026-09-17   +40.00  (a card filed ahead)      → not before the 16th, not on it: counted in neither
 *
 * So the 16th starts at 1,015,000 and nets −37,550 — and its start is **not** today's live balance (977,450 + 4,000).
 */
const OPENING = 1_000_000

function result(id: string, day: string, occurredAt: string, profit: number, loss: number): DayLossInput {
  return { id, day, occurred_at: occurredAt, profit_minor: profit, loss_minor: loss, sort_index: 0 }
}

const RESULTS: DayLossInput[] = [
  result('a', '2026-09-15', '2026-09-15T14:00:00+03:30', 25_000, 0),
  result('b', '2026-09-15', '2026-09-16T00:20:00+03:30', 0, 10_000),
  result('c', '2026-09-16', '2026-09-16T11:00:00+03:30', 0, 30_000),
  result('d', '2026-09-16', '2026-09-16T15:00:00+03:30', 0, 7_550),
  result('e', '2026-09-17', '2026-09-17T09:00:00+03:30', 4_000, 0),
]

describe('dayLoss', () => {
  it('nets the day by where each card is filed, and starts it from everything filed before', () => {
    expect(dayLoss(OPENING, RESULTS, '2026-09-16')).toEqual({
      day_net_minor: -37_550,
      balance_at_day_start_minor: 1_015_000,
    })
  })

  it('files a result by its day, not its instant — the after-midnight close belongs to the day before', () => {
    expect(dayLoss(OPENING, RESULTS, '2026-09-15')).toEqual({
      day_net_minor: 15_000,
      balance_at_day_start_minor: OPENING,
    })
  })

  it('is flat, from the opening balance, on a day with nothing before it and nothing on it', () => {
    expect(dayLoss(OPENING, RESULTS, '2026-09-01')).toEqual({ day_net_minor: 0, balance_at_day_start_minor: OPENING })
  })

  it('starts a later day from every day before it, whatever order the cards arrive in', () => {
    expect(dayLoss(OPENING, [...RESULTS].reverse(), '2026-09-18')).toEqual({
      day_net_minor: 0,
      balance_at_day_start_minor: 981_450,
    })
  })
})
