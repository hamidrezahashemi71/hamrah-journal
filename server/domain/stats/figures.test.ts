import { describe, expect, it } from 'vitest'

import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

const D1 = '2026-10-20'
const D2 = '2026-10-21'
const equity = (trades: NonNullable<Parameters<typeof tables>[0]['trades']>, days = [day(D1), day(D2)]) =>
  statsOf(tables({ trades, days }), { account: ACCOUNT, from: D1, to: D2 }).equity

describe('the figures under the curve', () => {
  it('gives the profit factor as gross win over gross loss in money, with n — and none with no loss (no ∞)', () => {
    expect(equity([trade(D1, '09:00', { net: '30.00' }), trade(D1, '09:10', { net: '-20.00' }), trade(D1, '09:20', { net: '-4.00' })]).profit_factor)
      .toEqual({ hundredths: 125, n: 3, gross_win_minor: 3000, gross_loss_minor: 2400 })
    expect(equity([trade(D1, '09:00', { net: '30.00' })]).profit_factor).toEqual({ hundredths: null, n: 1, gross_win_minor: 3000, gross_loss_minor: 0 })
  })

  it('finds the largest fall of closed P/L in close order: its money, the R of the same trades, and % of the balance at the peak', () => {
    const trades = [
      trade(D1, '09:00', { net: '50.00', r: '1.00' }),
      trade(D1, '09:10', { net: '-30.00', r: '-1.00' }),
      trade(D2, '09:00', { net: '-40.00', r: '-0.50' }),
      trade(D2, '09:10', { net: '10.00', r: '0.20' }),
    ]
    // Peak +50.00 after the first; the fall runs through the third: −70.00 over two trades, of 10,050.00 = 0.70 %.
    expect(equity(trades).max_drawdown).toEqual({ fall: { net_minor: -7000, r_hundredths: -150, r_n: 2 }, n: 2, bp: 70, from_day: D1, to_day: D2 })
    expect(equity([trade(D1, '09:00', { net: '5.00' })]).max_drawdown).toBeNull()
  })

  it('orders by the close, not the fill', () => {
    // By fill: +30, −20, −20, +20 — a fall of 40.00 over two. By close (09:05, 09:30, 09:50, 11:00): +30, −20, +20, −20 — 20.00 over one.
    const trades = [
      trade(D1, '09:00', { net: '30.00', closed_at: `${D1}T09:05:00Z` }),
      trade(D1, '09:10', { net: '-20.00', closed_at: `${D1}T11:00:00Z` }),
      trade(D1, '09:20', { net: '-20.00', closed_at: `${D1}T09:30:00Z` }),
      trade(D1, '09:40', { net: '20.00', closed_at: `${D1}T09:50:00Z` }),
    ]
    expect(equity(trades).max_drawdown).toMatchObject({ fall: { net_minor: -2000 }, n: 1 })
  })

  it('gives the longest losing streak — the earliest of equals — with its money and R', () => {
    const trades = [
      trade(D1, '09:00', { net: '-1.00', r: '-0.10' }), trade(D1, '09:10', { net: '-2.00', r: '-0.20' }), trade(D1, '09:20', { net: '3.00' }),
      trade(D1, '09:30', { net: '-4.00' }), trade(D1, '09:40', { net: '-5.00' }), trade(D1, '09:50', { net: '0.00' }), trade(D2, '09:00', { net: '-6.00' }),
    ]
    expect(equity(trades).losing_streak).toEqual({ n: 2, total: { net_minor: -300, r_hundredths: -30, r_n: 2 } })
    expect(equity([trade(D1, '09:00', { net: '1.00' })]).losing_streak).toBeNull()
  })

  it('names the worst day by its own trades’ net, with their R, and none when no day closed a trade', () => {
    const days = [day(D1, { net: '-12.00', r_sum: '-0.40', r_n: '2' }), day(D2, { net: '-30.00', r_sum: '-1.00', r_n: '1' })]
    expect(equity([], days).worst_day).toEqual({ day: D2, total: { net_minor: -3000, r_hundredths: -100, r_n: 1 } })
    expect(equity([]).worst_day).toBeNull()
  })
})
