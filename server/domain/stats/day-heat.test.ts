import { describe, expect, it } from 'vitest'

import { DayHeatSchema, type DayHeat } from '../../../shared/schemas/day-heat.ts'
import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { dayHeatOf } from './day-heat.ts'

/**
 * **«نقشهٔ عملکرد»'s days and its range's sums** (HEATMAP-1, D-1232) — tables built with the export's own headers. That each
 * day equals «کارنامهٔ روز»'s answer and the sums «آمار»'s, on a real journal, is `day-results.integration.test.ts`'s.
 *
 * Red-proofs, each against this file alone after a green no-op: the range's start or end not cut; an open trade counted as
 * closed; the net taken of every day's balance; the best day by money; the later of two equal days; a losing day as «best».
 */
const [BEFORE, D1, D2, D3, D4, AFTER] = ['2026-10-31', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-12-01']
const read = (input: Parameters<typeof tables>[0], from = '2026-11-01', to = '2026-11-30'): DayHeat =>
  DayHeatSchema.parse(dayHeatOf(tables(input), { account: ACCOUNT, from, to }))

const JOURNAL: Parameters<typeof tables>[0] = {
  days: [
    // Out of order on purpose, with a day on either side of the range.
    day(D2, { net: '-50.00', balance_start: '10100.00', pnl_day: '-50.00', balance_end: '10050.00' }),
    day(BEFORE, { net: '900.00', pnl_day: '900.00' }),
    day(D1, { net: '100.00', balance_start: '10000.00', pnl_day: '100.00', balance_end: '10100.00' }),
    day(D3), // a card, no trade
    day(D4, { net: '0.00', balance_start: '10050.00', pnl_day: '0.00', balance_end: '10050.00' }),
    day(AFTER, { net: '700.00', pnl_day: '700.00' }),
  ],
  trades: [
    trade(BEFORE, '09:00', { net: '900.00' }),
    trade(D1, '09:00', { net: '120.00' }), trade(D1, '10:00', { net: '-20.00' }),
    trade(D2, '09:00', { net: '-50.00' }), trade(D2, '10:00', { state: 'open', net: null, closed_at: null, closed_day: null }),
    trade(D4, '09:00', { net: '0.00' }),
    trade(AFTER, '09:00', { net: '700.00' }),
  ],
}

describe('the range’s days', () => {
  it('holds each day of the range a card is on, in order, with its trades and its result over its start', () => {
    const { days } = read(JOURNAL)
    expect(days.map((one) => one.day)).toEqual([D1, D2, D3, D4])
    expect(days[0]).toEqual({ day: D1, trades_n: 2, wins_n: 1, losses_n: 1, net_minor: 10_000, start_minor: 1_000_000, pnl_minor: 10_000, pnl_bp: 100 })
    expect(days[1]).toMatchObject({ trades_n: 2, wins_n: 0, losses_n: 1, net_minor: -5_000, pnl_bp: -50 })
    expect(days[2]).toMatchObject({ trades_n: 0, net_minor: null, pnl_minor: 0, pnl_bp: 0 })
    expect(days[3]).toMatchObject({ trades_n: 1, wins_n: 0, losses_n: 0, net_minor: 0, pnl_bp: 0 })
  })

  it('gives no percent of a start that is no positive amount', () => {
    const { days, best } = read({ days: [day(D1, { net: '10.00', balance_start: '0.00', pnl_day: '10.00', balance_end: '10.00' })], trades: [trade(D1, '09:00', { net: '10.00' })] })
    expect(days[0]).toMatchObject({ trades_n: 1, pnl_minor: 1_000, pnl_bp: null })
    expect(best).toBeNull()
  })
})

describe('the range’s sums', () => {
  it('counts the range’s own trades alone: the open one apart, the win rate over the closed, the net of the closed', () => {
    expect(read(JOURNAL).totals).toEqual({ trades_n: 5, wins_n: 1, losses_n: 2, win_rate: { n: 4, wins_n: 1, bp: 2500 }, net_minor: 5_000 })
  })

  it('takes the closed trades’ net, not the balance’s change: a trade closed by a card of a later day still counts here', () => {
    const { totals } = read({ days: [day(D1, { net: '30.00', pnl_day: '0.00' })], trades: [trade(D1, '09:00', { net: '30.00' })] })
    expect(totals.net_minor).toBe(3_000)
  })

  it('says nothing, never zero, of a range with no trade', () => {
    const { days, totals, best, worst } = read({})
    expect({ days, net: totals.net_minor, rate: totals.win_rate.bp, best, worst }).toEqual({ days: [], net: null, rate: null, best: null, worst: null })
  })
})

describe('the best day and the worst', () => {
  it('goes by the percent, not the money', () => {
    const { best, worst } = read({
      days: [
        day(D1, { balance_start: '10000.00', pnl_day: '100.00' }), day(D2, { balance_start: '1000.00', pnl_day: '50.00' }),
        day(D3, { balance_start: '10000.00', pnl_day: '-100.00' }), day(D4, { balance_start: '1000.00', pnl_day: '-50.00' }),
      ],
    })
    expect({ best, worst }).toEqual({ best: { day: D2, pnl_bp: 500 }, worst: { day: D4, pnl_bp: -500 } })
  })

  it('compares the percents exactly, not their rounded basis points', () => {
    const big = { balance_start: '100000.00' }
    const { best } = read({ days: [day(D1, { ...big, pnl_day: '96.00' }), day(D2, { ...big, pnl_day: '104.00' })] })
    expect(best).toEqual({ day: D2, pnl_bp: 10 }) // both are 0.10 %
    const tiny = read({ days: [day(D1, { ...big, pnl_day: '4.00' }), day(D2, { ...big, pnl_day: '-4.00' })] })
    expect({ best: tiny.best, worst: tiny.worst }).toEqual({ best: { day: D1, pnl_bp: 0 }, worst: { day: D2, pnl_bp: 0 } })
  })

  it('takes the earliest of equals, and a range of losses has no best day', () => {
    const { best, worst } = read({ days: [day(D2, { pnl_day: '-10.00' }), day(D1, { pnl_day: '-10.00' })] })
    expect({ best, worst }).toEqual({ best: null, worst: { day: D1, pnl_bp: -10 } })
  })
})
