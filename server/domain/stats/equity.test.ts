import { describe, expect, it } from 'vitest'

import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

const D0 = '2026-10-19'
const D1 = '2026-10-20'
const D2 = '2026-10-21'
const D3 = '2026-10-22'
const points = (input: Parameters<typeof tables>[0], from = D1, to = D1) => statsOf(tables(input), { account: ACCOUNT, from, to }).equity.points
const at = (hhmm: string): string => `${D1}T${hhmm}:00Z`

describe('the equity curve — the day’s lowest equity from the MAE readings (the owner’s ruling R1)', () => {
  it('is the balance before the position plus its worst move, exactly, with one position', () => {
    const [point] = points({ days: [day(D1, { pnl_day: '-20.00', balance_end: '9980.00' })], trades: [trade(D1, '09:00', { net: '-20.00', mae_money: '-35.00' })] })
    expect(point).toMatchObject({ day: D1, balance_minor: 998_000, equity_low_minor: 996_500, bound: false })
  })

  it('carries what closed before into the next position’s low, and a day with no position is its balance', () => {
    const trades = [trade(D1, '09:00', { net: '10.00', mae_money: '-5.00' }), trade(D1, '09:30', { net: '-20.00', mae_money: '-30.00' })]
    const [busy] = points({ days: [day(D1, { pnl_day: '-10.00', balance_end: '9990.00' })], trades })
    expect(busy).toMatchObject({ equity_low_minor: 998_000, bound: false }) // 10000 + 10 − 30
    expect(points({ days: [day(D1)] })[0]).toMatchObject({ equity_low_minor: 1_000_000, bound: false })
  })

  it('adds the worst moves of positions open together, and marks the point a bound', () => {
    const trades = [
      trade(D1, '09:00', { net: '5.00', mae_money: '-10.00', closed_at: at('09:30') }),
      trade(D1, '09:10', { net: '5.00', mae_money: '-15.00', closed_at: at('09:20') }),
    ]
    expect(points({ days: [day(D1, { pnl_day: '10.00', balance_end: '10010.00' })], trades })[0]).toMatchObject({ equity_low_minor: 997_500, bound: true })
  })

  it('is unknown — never guessed — with a position lacking a reading, still open, or crossing the day’s start or end', () => {
    const days = [day(D0), day(D1), day(D2)]
    expect(points({ days, trades: [trade(D1, '09:00', { net: '-1.00' })] })[0]?.equity_low_minor).toBeNull()
    expect(points({ days, trades: [trade(D1, '09:00', { net: '-1.00', mae_money: '-2.00', closed_day: D2 })] })[0]?.equity_low_minor).toBeNull()
    expect(points({ days, trades: [trade(D0, '09:00', { net: '-1.00', mae_money: '-2.00', closed_day: D1 })] })[0]?.equity_low_minor).toBeNull()
    expect(points({ days, trades: [trade(D0, '09:00', { state: 'open', closed_at: null, closed_day: null })] })[0]?.equity_low_minor).toBeNull()
  })

  it('is unknown on a day whose balance moved by more than its measured positions — a deposit, or a result of no reading', () => {
    // data-integrity-reviewer (STATS-1A, M1): a 500.00 deposit filed that day — its moment is not in the row.
    const deposit = [day(D1, { pnl_day: '-20.00', balance_end: '10480.00' })]
    expect(points({ days: deposit, trades: [trade(D1, '09:00', { net: '-20.00', mae_money: '-35.00' })] })[0]?.equity_low_minor).toBeNull()
    // A #result settling no #trade: a position of the day with no reading at all.
    const unlinked = [day(D1, { pnl_day: '-70.00', balance_end: '9930.00' })]
    expect(points({ days: unlinked, trades: [trade(D1, '09:00', { net: '-20.00', mae_money: '-35.00' })] })[0]?.equity_low_minor).toBeNull()
  })
})

describe('the peak and the firm’s two lines', () => {
  const days = [
    day(D1, { pnl_day: '100.00', balance_end: '10100.00', r30_limit_bp: '500', r31_limit_bp: '1200' }),
    day(D2, { pnl_day: '0.00', balance_start: '10100.00', balance_end: '10600.00', r30_limit_bp: '500', r31_limit_bp: '1200' }), // a 500.00 deposit
    day(D3, { pnl_day: '-50.00', balance_start: '10600.00', balance_end: '10550.00', r30_limit_bp: '500', r31_limit_bp: '1200' }),
  ]

  it('takes the peak as paid-in plus the highest closed P/L — a deposit is never a new high (R8, D-558)', () => {
    expect(points({ days }, D1, D3).map((point) => [point.balance_minor, point.peak_minor])).toEqual([[1_010_000, 1_010_000], [1_060_000, 1_060_000], [1_055_000, 1_060_000]])
  })

  it('draws R31 under the initial balance (static) and none when it trails, and R30 under the day’s start balance', () => {
    expect(points({ days }, D1, D3).map((point) => [point.r31_floor_minor, point.r30_floor_minor])).toEqual([[880_000, 950_000], [880_000, 959_500], [880_000, 1_007_000]])
    // Trailing is not measured (D-990): the journal keeps the peak by day, MetaTrader trails it by deal — no floor is drawn
    // from a day-end peak, and R30 stays as it was.
    const trailing = days.map((one) => ({ ...one, r31_mode: 'trailing' }))
    expect(points({ days: trailing }, D1, D3).map((point) => [point.r31_floor_minor, point.r30_floor_minor])).toEqual([[null, 950_000], [null, 959_500], [null, 1_007_000]])
  })

  it('agrees with the tile in trailing mode: no point has an R31 floor while the cap says trailing (D-988 S1, D-990)', () => {
    // S1's first case: a dip to 9,940.00, then a gain the same day to 10,700.00. A day-end-peak floor (12 % under 10,700.00
    // = 9,416.00) would sit above nothing here, but on a later dip it drew a breach the deals never made — so none at all.
    const trailing = [day(D1, { r31_mode: 'trailing', r31_limit_bp: '1200', net: '700.00', pnl_day: '700.00', balance_end: '10700.00' })]
    const report = statsOf(tables({ days: trailing, trades: [trade(D1, '09:00', { net: '700.00', mae_money: '-60.00' })] }), { account: ACCOUNT, from: D1, to: D1 })
    expect(report.caps.total).toEqual({ state: 'trailing', limit_bp: 1200 })
    expect(report.equity.points.map((point) => point.r31_floor_minor)).toEqual([null])
  })

  it('leaves R30 unknown on a day a position was carried into, unless he judges it by the start balance; off is empty', () => {
    const carried = [trade(D1, '09:00', { net: '1.00', mae_money: '-1.00', closed_day: D2 })]
    expect(points({ days, trades: carried }, D2, D2)[0]?.r30_floor_minor).toBeNull()
    const bySod = days.map((one) => ({ ...one, r30_basis: 'balance_sod' }))
    expect(points({ days: bySod, trades: carried }, D2, D2)[0]?.r30_floor_minor).toBe(959_500)
    expect(points({ days: [day(D1)] })[0]).toMatchObject({ r30_floor_minor: null, r31_floor_minor: null })
  })

  it('draws no R31 on a base that is no positive amount — unavailable, as the guard says (data-integrity-reviewer, m1)', () => {
    const unfunded = [day(D1, { initial_balance: '0.00', balance_start: '0.00', balance_end: '0.00', r31_limit_bp: '1200' })]
    expect(points({ days: unfunded })[0]?.r31_floor_minor).toBeNull()
  })
})
