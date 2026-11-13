import { describe, expect, it } from 'vitest'

import { MISTAKE_IDS } from '../../../shared/mistakes/index.ts'
import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

const D1 = '2026-10-20'
const D2 = '2026-10-21'
const report = (input: Parameters<typeof tables>[0]) => statsOf(tables({ days: [day(D1), day(D2)], ...input }), { account: ACCOUNT, from: D1, to: D2 })
const cellOf = (r: ReturnType<typeof report>, dimension: string, key: string | null) =>
  [...r.works, ...r.costs, ...r.small].find((cell) => cell.dimension === dimension && cell.key === key)

describe('the cells — the brief’s buckets, each with its n', () => {
  it('buckets plan age < 10 / 10–60 / > 60 / no plan at their edges, and keeps an unstamped plan apart', () => {
    const r = report({ trades: [
      trade(D1, '09:00', { net: '1.00', from_plan_card_id: 'p', plan_age_min: '9' }),
      trade(D1, '09:10', { net: '1.00', from_plan_card_id: 'p', plan_age_min: '10' }),
      trade(D1, '09:20', { net: '1.00', from_plan_card_id: 'p', plan_age_min: '60' }),
      trade(D1, '09:30', { net: '1.00', from_plan_card_id: 'p', plan_age_min: '61' }),
      trade(D1, '09:40', { net: '1.00' }),
      trade(D1, '09:50', { net: '1.00', from_plan_card_id: 'p' }),
    ] })
    expect(['LT10', '10_60', 'GT60', 'NO_PLAN', null].map((key) => cellOf(r, 'plan_age', key)?.amount.n)).toEqual([1, 2, 1, 1, 1])
  })

  it('buckets the loss gap < 15 / ≥ 15 / none, and the trade number 1 / 2 / 3+', () => {
    const r = report({ trades: [
      trade(D1, '09:00', { net: '1.00', since_last_loss_min: '14', trade_no: '1' }),
      trade(D1, '09:10', { net: '1.00', since_last_loss_min: '15', trade_no: '2' }),
      trade(D1, '09:20', { net: '1.00', trade_no: '3' }),
      trade(D1, '09:30', { net: '1.00', trade_no: '7' }),
    ] })
    expect(['LT15', 'GE15', 'NONE'].map((key) => cellOf(r, 'since_loss', key)?.amount.n)).toEqual([1, 1, 2])
    expect(['1', '2', '3+'].map((key) => cellOf(r, 'trade_no', key)?.amount.n)).toEqual([1, 1, 2])
  })

  it('reads an exit by his reason over MetaTrader’s, and a trade whose closes differ as MIXED', () => {
    const r = report({ trades: [
      trade(D1, '09:00', { net: '1.00', exit_reason: 'OTHER', exit_why: 'FEAR' }),
      trade(D1, '09:10', { net: '1.00', exit_reason: 'TARGET', exit_why: '-' }),
      trade(D1, '09:20', { net: '1.00', exit_reason: 'OTHER TARGET', exit_why: 'PARTIAL -' }),
      trade(D1, '09:30', { net: '1.00', exit_reason: '-', exit_why: '-' }),
    ] })
    expect(['FEAR', 'TARGET', 'MIXED', null].map((key) => cellOf(r, 'exit_reason', key)?.amount.n)).toEqual([1, 1, 1, 1])
  })

  it('lists a cell of 4 trades as a small sample — its n only — and one of 5 by its money (R2; UI_DESIGN_SYSTEM §6)', () => {
    const five = Array.from({ length: 5 }, (_, index) => trade(D1, `10:0${String(index)}`, { net: '2.00', r: '0.50', setup: 'SP2L@1.0' }))
    const four = Array.from({ length: 4 }, (_, index) => trade(D2, `10:0${String(index)}`, { net: '-3.00', r: '-1.00', setup: 'BLSH@1.0' }))
    const r = report({ trades: [...five, ...four] })
    expect(r.works.find((cell) => cell.dimension === 'setup')).toEqual({
      dimension: 'setup', key: 'SP2L@1.0',
      amount: { n: 5, sum: { net_minor: 1000, r_hundredths: 250, r_n: 5 }, per_trade: { net_minor: 200, r_hundredths: 50, r_n: 5 } },
    })
    expect(r.small.find((cell) => cell.dimension === 'setup')).toMatchObject({ key: 'BLSH@1.0', amount: { n: 4 } })
    expect([...r.works, ...r.costs].some((cell) => cell.key === 'BLSH@1.0')).toBe(false)
  })

  it('orders what works by money, the most first, and what cost by money, the most lost first — never by R (R5)', () => {
    const rows = [
      ...Array.from({ length: 5 }, () => trade(D1, '09:00', { net: '1.00', r: '2.00', entry_mood: 'CALM' })),
      ...Array.from({ length: 5 }, () => trade(D1, '09:00', { net: '9.00', r: '0.10', entry_mood: 'CONFIDENT' })),
      ...Array.from({ length: 5 }, () => trade(D1, '09:00', { net: '-1.00', r: '-3.00', entry_mood: 'GREEDY' })),
      ...Array.from({ length: 5 }, () => trade(D1, '09:00', { net: '-5.00', r: '-0.20', entry_mood: 'ANGRY' })),
    ]
    const r = report({ trades: rows })
    expect(r.works.filter((cell) => cell.dimension === 'entry_mood').map((cell) => cell.key)).toEqual(['CONFIDENT', 'CALM'])
    expect(r.costs.filter((cell) => cell.dimension === 'entry_mood').map((cell) => cell.key)).toEqual(['ANGRY', 'GREEDY'])
  })

  it('counts only closed trades in a cell, and gives no R where no trade had a stop — never 0', () => {
    const r = report({ trades: [trade(D1, '09:00', { net: '4.00', session: 'LONDON' }), trade(D1, '09:10', { state: 'open', session: 'LONDON', closed_at: null, closed_day: null })] })
    expect(cellOf(r, 'session', 'LONDON')?.amount).toEqual({ n: 1, sum: { net_minor: 400, r_hundredths: null, r_n: 0 }, per_trade: { net_minor: 400, r_hundredths: null, r_n: 0 } })
    expect({ closed: r.closed_n, open: r.open_n }).toEqual({ closed: 1, open: 1 })
  })

  it('puts the day after a new P/L peak in its own bucket — the pre-spend check — and a quiet day is not “the day before”', () => {
    const D0 = '2026-10-19'
    const days = [day(D0, { pnl_day: '5.00', balance_end: '10005.00' }), day(D1, { pnl_day: '0.00', balance_start: '10005.00', balance_end: '10005.00' }), day(D2, { balance_start: '10005.00', balance_end: '10005.00' })]
    const r = statsOf(tables({ days, trades: [trade(D2, '09:00', { net: '1.00' }), trade(D0, '09:00', { net: '5.00' })] }), { account: ACCOUNT, from: D1, to: D2 })
    expect(cellOf(r, 'after_peak', 'YES')?.amount.n).toBe(1)
    expect(cellOf(r, 'after_peak', 'NO')).toBeUndefined()
  })

  it('has a mistake row for every tag of the registry, PRE_SPEND among them, a trade in each of its tags’ rows', () => {
    const r = report({ trades: [trade(D1, '09:00', { net: '-2.00', mistake_tags: 'PRE_SPEND OVERSIZED' }), trade(D1, '09:10', { net: '1.00' })] })
    expect(r.mistakes.map((row) => row.tag)).toEqual(MISTAKE_IDS)
    expect(r.mistakes.find((row) => row.tag === 'PRE_SPEND')?.amount.sum.net_minor).toBe(-200)
    expect(r.mistakes.find((row) => row.tag === 'OVERSIZED')?.amount.n).toBe(1)
    expect(r.mistakes.find((row) => row.tag === 'CHASED')?.amount).toEqual({ n: 0, sum: { net_minor: 0, r_hundredths: null, r_n: 0 }, per_trade: null })
  })
})

describe('by order type (GREEN-4, D-983)', () => {
  it('cuts the trades by how their opening order was placed, an unread one apart as «ثبت نشده»', () => {
    const r = report({ trades: [
      trade(D1, '09:00', { net: '1.00', order_type: 'STOP' }),
      trade(D1, '09:10', { net: '-1.00', order_type: 'STOP' }),
      trade(D1, '09:20', { net: '1.00', order_type: 'MARKET' }),
      trade(D1, '09:30', { net: '1.00' }),
    ] })
    expect(['STOP', 'MARKET', 'LIMIT', null].map((key) => cellOf(r, 'order_type', key)?.amount.n)).toEqual([2, 1, undefined, 1])
    expect(cellOf(r, 'order_type', 'STOP')?.amount.sum.net_minor).toBe(0)
  })
})
