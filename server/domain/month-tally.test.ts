import { describe, expect, it } from 'vitest'

import type { DayLossInput } from './balance.ts'
import { dayLoss } from './balance.ts'
import { monthDayTally } from './month-tally.ts'

/**
 * FIELD-1A item 1 (D-573). Every expected value worked out by hand; a result's profit and loss are already its net
 * (D-223), a trade's commission and swap are its own day's costs.
 */
const MONTH = '2026-10'

function card(id: string, kind: DayLossInput['kind'], day: string, money: Partial<DayLossInput>): DayLossInput {
  return {
    id, kind, day, occurred_at: `${day}T10:00:00+03:30`, profit_minor: null, loss_minor: null,
    commission_minor: null, swap_minor: null, amount_minor: null, sort_index: 0, ...money,
  }
}

const result = (id: string, day: string, profit: number, loss: number) => card(id, 'RESULT', day, { profit_minor: profit, loss_minor: loss })
const trade = (id: string, day: string, commission: number, swap: number | null) => card(id, 'TRADE', day, { commission_minor: commission, swap_minor: swap })

describe('monthDayTally', () => {
  it('marks a profit day with its trades and its net', () => {
    const marks = monthDayTally([result('r1', '2026-10-05', 12_000, 0), result('r2', '2026-10-05', 0, 2_500)], MONTH)
    expect(marks.get('2026-10-05')).toEqual({ closed_n: 2, net_minor: 9_500 })
  })

  it('marks a loss day', () => {
    expect(monthDayTally([result('r1', '2026-10-06', 0, 4_000)], MONTH).get('2026-10-06')).toEqual({ closed_n: 1, net_minor: -4_000 })
  })

  it('gives a day with no closed trade no net, even when an opening commission moved its P/L', () => {
    // The trade opened today closes tomorrow: today has a cost and no result, so it carries no colour.
    expect(monthDayTally([trade('t1', '2026-10-07', -700, null)], MONTH).get('2026-10-07')).toEqual({ closed_n: 0, net_minor: null })
  })

  it("counts the day's own trade costs, so a result-positive day can net negative", () => {
    // +300 result, −700 commission, −50 swap → −450: the same figure the day header shows.
    const cards = [trade('t1', '2026-10-08', -700, -50), result('r1', '2026-10-08', 300, 0)]
    expect(monthDayTally(cards, MONTH).get('2026-10-08')).toEqual({ closed_n: 1, net_minor: -450 })
    expect(dayLoss(0, cards, '2026-10-08').day_net_minor).toBe(-450)
  })

  it('keeps to the month asked for', () => {
    const marks = monthDayTally([result('r1', '2026-09-30', 100, 0), result('r2', '2026-11-01', 100, 0)], MONTH)
    expect(marks.size).toBe(0)
  })
})
