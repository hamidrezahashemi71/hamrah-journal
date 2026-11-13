import { describe, expect, it } from 'vitest'

import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { scaledPrices } from './read-cells.ts'
import { statsOf } from './report.ts'

/**
 * **Daily P&L, and the trade table with its R:R** (STATS-1C B2, B4; D-987). Red-proofs, each against this file alone:
 * prices at two scales read anyway; a day with no closed trade drawn as 0; the table in close order instead of newest
 * first.
 */
const D1 = '2026-10-20'
const D2 = '2026-10-21'
const D3 = '2026-10-22'
const scope = { account: ACCOUNT, from: D1, to: D3 }

describe('a trade’s prices, read for its R:R', () => {
  it('are the digits at the instrument’s own scale — none at two scales, unreadable, or with one missing', () => {
    expect(scaledPrices('4400.00', '4395.00', '4410.00')).toEqual([440_000, 439_500, 441_000])
    expect(scaledPrices('1.08512', '1.08412', '1.08712')).toEqual([108_512, 108_412, 108_712])
    expect(scaledPrices('4400.00', null, '4410.00')).toBeNull()
    // One unreadable cell gives that row no R:R; it never refuses the report (data-integrity-reviewer m2).
    expect(scaledPrices('4400.0', '4395.00', '4410.00')).toBeNull()
    expect(scaledPrices('4400.00', '-4395.00', '4410.00')).toBeNull()
    expect(scaledPrices('4400.00', '4395.00', '4.41e3')).toBeNull()
  })
})

describe('the trade table', () => {
  it('lists the closed trades newest first, with money and R, «طبق پلن» as answered, and the R:R its prices planned', () => {
    const trades = [
      trade(D1, '09:00', { net: '9.42', r: '2.00', setup: 'BLSH v1.0', plan_adherence: 'YES', entry: '4400.00', stop: '4395.00', target: '4410.00' }),
      trade(D2, '09:00', { net: '-4.71', plan_adherence: 'PARTLY', entry: '4400.00', stop: '4400.00', target: '4410.00' }),
      trade(D2, '10:00', { state: 'open', closed_at: null, closed_day: null }),
      trade(D3, '09:00', { net: '4.71', r: '1.00', entry: '4400.00', stop: '4395.00' }),
    ]
    const rows = statsOf(tables({ days: [day(D1), day(D2), day(D3)], trades }), scope).trades
    expect(rows.map((row) => [row.journal_day, row.setup, row.figure, row.plan_adherence, row.rr_hundredths])).toEqual([
      [D3, null, { net_minor: 471, r_hundredths: 100, r_n: 1 }, null, null],
      [D2, null, { net_minor: -471, r_hundredths: null, r_n: 0 }, 'PARTLY', null], // a stop at the entry: no distance, no R:R
      [D1, 'BLSH v1.0', { net_minor: 942, r_hundredths: 200, r_n: 1 }, 'YES', 200],
    ])
  })
})

describe('daily P&L', () => {
  it('is each day’s net with its R, none on a day nothing closed, and the running sum — R over the days with one', () => {
    const days = [
      day(D1, { net: '9.42', r_sum: '2.00', r_n: '1' }),
      day(D2),
      day(D3, { net: '-4.71', r_n: '0' }),
    ]
    expect(statsOf(tables({ days }), scope).daily).toEqual([
      { day: D1, total: { net_minor: 942, r_hundredths: 200, r_n: 1 }, cumulative: { net_minor: 942, r_hundredths: 200, r_n: 1 } },
      { day: D2, total: null, cumulative: { net_minor: 942, r_hundredths: 200, r_n: 1 } },
      { day: D3, total: { net_minor: -471, r_hundredths: null, r_n: 0 }, cumulative: { net_minor: 471, r_hundredths: 200, r_n: 1 } },
    ])
  })
})
