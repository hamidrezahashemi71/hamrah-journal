import { describe, expect, it } from 'vitest'

import { DayResultsSchema, type DayResults } from '../../../shared/schemas/day-results.ts'
import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { dayResultsOf } from './day-results.ts'
import { StatsRefused } from './rows.ts'

/**
 * **«کارنامهٔ روز» — one day's results by «آمار»'s own functions** (DAY-STATS-1 C1, D-1155). Tables built as rows with the
 * export's own headers. That the answer equals «آمار»'s report for (day, day) on a real journal is
 * `server/http/day-results.integration.test.ts`'s. Red-proofs, each against this file alone after a green no-op: a flat
 * trade counted as a loss (`winLossOf`'s `net ≤ 0`); ideas keyed by plan; the percent by `Math.round`; the best trade's
 * tie by the instant's string; the percent taken of a start ≤ 0.
 */
const D = '2026-11-24'
const YESTERDAY = '2026-11-23'
const read = (input: Parameters<typeof tables>[0], of = D): DayResults => DayResultsSchema.parse(dayResultsOf(tables(input), { account: ACCOUNT, day: of }))
const row = (cells: Record<string, string> = {}) => day(D, { balance_start: '9922.73', pnl_day: '76.85', balance_end: '9999.58', ...cells })

describe('the day’s trades and its ideas', () => {
  it('counts the legs of one pyramid as one idea, whatever plan each came from — and an open trade among the trades', () => {
    const answer = read({
      days: [row()],
      trades: [
        trade(D, '09:00', { net: '10.00', r: '1.00', pyramid_id: 'DEAL:7001', leg_index: '1', from_plan_card_id: 'plan-a' }),
        trade(D, '09:00', { net: '12.00', r: '1.20', pyramid_id: 'DEAL:7001', leg_index: '2', from_plan_card_id: 'plan-b' }),
        trade(D, '11:00', { state: 'open', net: null, closed_at: null, closed_day: null }),
      ],
    })
    expect(answer.trades).toEqual({ n: 3, open_n: 1, ideas_n: 2 })
    expect(answer.closed.n).toBe(2)
  })

  it('counts a carried pyramid’s leg of today as today’s one idea; a leg whose pyramid is not known is its own', () => {
    const carried = read({ days: [row()], trades: [trade(YESTERDAY, '15:00', { net: '5.00', pyramid_id: 'DEAL:9', leg_index: '1' }), trade(D, '09:00', { net: '5.00', pyramid_id: 'DEAL:9', leg_index: '2' })] })
    expect(carried.trades).toEqual({ n: 1, open_n: 0, ideas_n: 1 })
    const unknown = read({ days: [row()], trades: [trade(D, '09:00', { pyramid_id: null }), trade(D, '09:01', { pyramid_id: null })] })
    expect(unknown.trades.ideas_n).toBe(2) // an upper bound, never fewer
  })
})

describe('the closed trades, as «آمار» counts them', () => {
  it('splits wins, losses and flat by the net — exactly 0 is flat, −0.16 a loss — with each side’s R over its own R’s', () => {
    const answer = read({
      days: [row({ net: '19.84', r_sum: '1.50', r_n: '3' })],
      trades: [
        trade(D, '09:00', { net: '20.00', r: '2.00' }),
        trade(D, '10:00', { net: '0.00', r: '0.00' }),
        trade(D, '11:00', { net: '-0.16', r: '-0.50' }),
        trade(D, '12:00', { net: '0.00' }), // no stop: no R
      ],
    })
    expect(answer.closed).toEqual({
      n: 4,
      wins: { n: 1, sum: { net_minor: 2000, r_hundredths: 200, r_n: 1 }, per_trade: { net_minor: 2000, r_hundredths: 200, r_n: 1 } },
      losses: { n: 1, sum: { net_minor: -16, r_hundredths: -50, r_n: 1 }, per_trade: { net_minor: -16, r_hundredths: -50, r_n: 1 } },
      flat_n: 2,
      net: { net_minor: 1984, r_hundredths: 150, r_n: 3 }, // the day's pair, R over the three with a stop
    })
  })

  it('counts «طبق پلن» on the closed trades — unanswered is never «نه», an open trade not at all', () => {
    const answer = read({
      days: [row()],
      trades: [
        trade(D, '09:00', { net: '1.00', plan_adherence: 'YES' }), trade(D, '09:10', { net: '1.00', plan_adherence: 'YES' }),
        trade(D, '09:20', { net: '1.00', plan_adherence: 'PARTLY' }), trade(D, '09:30', { net: '1.00', plan_adherence: 'NO' }),
        trade(D, '09:40', { net: '1.00' }), trade(D, '09:50', { state: 'open', net: null, closed_at: null, closed_day: null, plan_adherence: 'NO' }),
      ],
    })
    expect(answer.adherence).toEqual({ yes: 2, partly: 1, no: 1, unanswered: 1 })
  })

  it('names the best trade by R — a tie to the earliest fill by instant, then the id; none when no trade has an R', () => {
    const tied = [
      trade(D, '09:00', { card_id: 'b-same', occurred_at: `${D}T09:30:00+03:30`, net: '5.00', r: '1.11', direction: 'SHORT', symbol: 'XAUUSD' }),
      // 06:00Z is 09:30 in Tehran: the same instant, written with another offset — the id decides.
      trade(D, '09:00', { card_id: 'a-same', occurred_at: `${D}T06:00:00Z`, net: '6.00', r: '1.11', direction: 'LONG', symbol: 'XAUUSD' }),
      trade(D, '09:00', { net: '9.00', r: '0.50' }),
    ]
    expect(read({ days: [row()], trades: tied }).best?.card_id).toBe('a-same')
    // Earlier by the instant, though later by the string («09:10+03:30» is 05:40Z, after «06:00Z» in string order).
    const earliest = trade(D, '09:00', { card_id: 'c-earliest', occurred_at: `${D}T09:10:00+03:30`, net: '4.00', r: '1.11', direction: 'SHORT', symbol: 'XAUUSD' })
    expect(read({ days: [row()], trades: [...tied, earliest] }).best).toEqual({
      card_id: 'c-earliest', occurred_at: `${D}T09:10:00+03:30`, figure: { net_minor: 400, r_hundredths: 111, r_n: 1 }, direction: 'SHORT', symbol: 'XAUUSD',
    })
    expect(read({ days: [row()], trades: [trade(D, '09:00', { net: '9.00' })] }).best).toBeNull()
  })
})

describe('the balance', () => {
  it('is the day’s start, end and P/L, the P/L in basis points half away from zero — his 11-24: +0.77 %', () => {
    expect(read({ days: [row({ net: '76.85', r_sum: '-1.42', r_n: '11' })] }).balance).toEqual({
      start_minor: 992_273, end_minor: 999_958, pnl_minor: 7_685, pnl_bp: 77, moved_otherwise: false,
    })
    // −0.005 % exactly: −0.5 bp is −1, never 0 and never −0.
    const half = read({ days: [day(D, { net: '-0.50', balance_start: '10000.00', pnl_day: '-0.50', balance_end: '9999.50' })] }).balance
    expect(half?.pnl_bp).toBe(-1)
    expect(Object.is(half?.pnl_bp, -0)).toBe(false)
  })

  it('has no percent of a start that is no positive amount — checked before the ratio, which refuses one', () => {
    const answer = read({ days: [day(D, { initial_balance: '0.00', balance_start: '0.00', pnl_day: '5.00', balance_end: '5.00', net: '5.00' })] })
    expect(answer.balance).toEqual({ start_minor: 0, end_minor: 500, pnl_minor: 500, pnl_bp: null, moved_otherwise: false })
  })

  it('says when the balance moved by more than the day’s trades — a close of another day’s trade, a deposit', () => {
    // The day's trades closed +76.85, but its cards moved the balance −10.00 more: a #result of an earlier day's trade.
    expect(read({ days: [row({ net: '76.85', pnl_day: '66.85', balance_end: '9989.58' })] }).balance?.moved_otherwise).toBe(true)
    // P/L as the trades, but the end is 500.00 above it: a deposit (never P/L, D-340).
    expect(read({ days: [row({ net: '76.85', balance_end: '10499.58' })] }).balance?.moved_otherwise).toBe(true)
    // Nothing closed, nothing moved: the trades' net is 0 and so is the P/L.
    expect(read({ days: [row({ pnl_day: '0.00', balance_end: '9922.73' })] }).balance?.moved_otherwise).toBe(false)
  })

  it('is none, and every count 0, on a day with no row — nothing filed under it', () => {
    expect(read({ days: [day(YESTERDAY)] })).toEqual({
      day: D, currency: 'USD', trades: { n: 0, open_n: 0, ideas_n: 0 },
      closed: { n: 0, wins: { n: 0, sum: { net_minor: 0, r_hundredths: null, r_n: 0 }, per_trade: null }, losses: { n: 0, sum: { net_minor: 0, r_hundredths: null, r_n: 0 }, per_trade: null }, flat_n: 0, net: null },
      adherence: { yes: 0, partly: 0, no: 0, unanswered: 0 }, best: null, balance: null,
    })
  })
})

describe('one account', () => {
  it('refuses a row of another account', () => {
    expect(() => read({ days: [row()], trades: [trade(D, '09:00', { account_id: 'another-account' })] })).toThrow(StatsRefused)
  })

  it('holds no R without its money beside it (R5)', () => {
    const answer = read({ days: [row({ net: '9.00', r_sum: '1.00', r_n: '1' })], trades: [trade(D, '09:00', { net: '9.00', r: '1.00' })] })
    const alone = (value: unknown, at: string): string[] => {
      if (value === null || typeof value !== 'object') return []
      const object = value as Record<string, unknown>
      return Object.entries(object).flatMap(([key, inner]) =>
        key === 'r_hundredths' && !('net_minor' in object) ? [`${at}.${key}`] : alone(inner, `${at}.${key}`))
    }
    expect(alone(answer, 'answer')).toEqual([])
    expect(alone({ best: { r_hundredths: 1 } }, 'probe')).toEqual(['probe.best.r_hundredths']) // the walk itself finds one
  })
})
