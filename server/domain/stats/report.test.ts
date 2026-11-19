import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { StatsReportSchema } from '../../../shared/schemas/stats.ts'
import { ACCOUNT, ACCOUNT_ID, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'
import { StatsRefused } from './rows.ts'

const D1 = '2026-10-20'
const scope = { account: ACCOUNT, from: D1, to: D1 }

describe('one account, one mode, one actor — never merged (SIM-D3, D-882)', () => {
  it('refuses a row of another mode, of another account, or two actors in one read', () => {
    expect(() => statsOf(tables({ days: [day(D1, { mode: 'SIM' })] }), scope)).toThrow(StatsRefused)
    expect(() => statsOf(tables({ days: [day(D1, { account_id: '7d1b2c3e-0000-4000-8000-000000000002' })] }), scope)).toThrow(StatsRefused)
    expect(() => statsOf(tables({ days: [day(D1)], trades: [trade(D1, '09:00', { actor: 'MECHANICAL' })] }), scope)).toThrow(StatsRefused)
  })

  it('reads a SIM account in its own mode, and the mechanical player’s account as his — labelled so', () => {
    const sim = { ...ACCOUNT, mode: 'SIM' } as const
    expect(statsOf(tables({ days: [day(D1, { mode: 'SIM', actor: 'MECHANICAL' })] }), { ...scope, account: sim })).toMatchObject({ mode: 'SIM', actor: 'MECHANICAL' })
    expect(statsOf(tables({}), scope)).toMatchObject({ account_id: ACCOUNT_ID, mode: 'WORK', actor: 'OWNER', closed_n: 0 })
  })
})

describe('«اجرای پلن» — the block the page opens with (Toma, amendment A)', () => {
  it('counts every trade of the range, open or closed, with its n', () => {
    const trades = [
      trade(D1, '09:00', { net: '5.00', from_plan_card_id: 'p', plan_adherence: 'YES', exit_reason: 'TARGET', exit_why: '-', gates_at_fill: 'Q1 FIRST_TOUCH', setup_outside: 'N' }),
      trade(D1, '09:10', { net: '-5.00', plan_adherence: 'PARTLY', exit_reason: 'OTHER OTHER', exit_why: 'FEAR -', mistake_tags: 'CHASED OVERSIZED', setup_outside: 'Y' }),
      trade(D1, '09:20', { net: '1.00', exit_reason: '-', exit_why: '-', mistake_tags: 'PRE_SPEND' }),
      trade(D1, '09:30', { state: 'open', closed_at: null, closed_day: null, plan_adherence: 'NO', gates_at_fill: 'DAY_END' }),
    ]
    expect(statsOf(tables({ days: [day(D1)], trades }), scope).execution).toEqual({
      trades_n: 4, from_plan_n: 1,
      adherence: { yes: 1, partly: 1, no: 1, unanswered: 1 },
      exits: { closes_n: 4, by_plan_n: 1, other_n: 2, unread_n: 1, by_reason: [{ reason: 'TARGET', n: 1 }, { reason: 'FEAR', n: 1 }, { reason: 'OTHER', n: 1 }] },
      gated_n: 2, gate_rows_n: 3,
      mistakes_n: 3, mistakes_per_trade_hundredths: 75,
      setup_outside_n: 1, setup_known_n: 2,
    })
  })
})

/**
 * Where an R figure may stand (R5) — always in an object that holds its money:
 * - `r_hundredths` beside `net_minor` (a `MoneyR`), or beside `net_hundredths` (the payoff: a ratio beside its money's);
 * - `r_low_hundredths` / `r_high_hundredths` (STATS-1C's interval) only beside BOTH `net_minor` and the `r_hundredths` mean;
 * - `rr_hundredths` is the trade table's planned R:R, a ratio of two price distances and no R result (D-987) — named here,
 *   not passed by an accident of its spelling;
 * - `r_mean_hundredths` and its interval only in a MISSED plan's row — an object holding the verdict counts (`target_n`,
 *   `stop_n`): a hypothetical R, and a missed plan moved no money (PLAY-1A, D-994; the brief's "expectancy in R"). Named
 *   here, and nowhere else allowed.
 * Two counts are R-named and are no R. Any other R-named key is flagged by name.
 */
const R_COUNTS = ['r_n', 'r_unknown_n']
const PLANNED_RATIOS = ['rr_hundredths']
const HYPOTHETICAL_R = ['r_mean_hundredths', 'r_low_hundredths', 'r_high_hundredths']

/** Every key holding an R figure, and whether its object holds the money beside it (R5, the brief's amendment E). */
function rKeysWithoutMoney(value: unknown, at = '$'): string[] {
  if (Array.isArray(value)) return value.flatMap((one, index) => rKeysWithoutMoney(one, `${at}[${String(index)}]`))
  if (value === null || typeof value !== 'object') return []
  const object = value as Record<string, unknown>
  const own = Object.keys(object).flatMap((key) => {
    if (R_COUNTS.includes(key) || PLANNED_RATIOS.includes(key)) return []
    if (HYPOTHETICAL_R.includes(key) && 'target_n' in object && 'stop_n' in object && !('net_minor' in object)) return []
    if (key === 'r_hundredths') return 'net_minor' in object || 'net_hundredths' in object ? [] : [`${at}.${key}`]
    if (key === 'r_low_hundredths' || key === 'r_high_hundredths') return 'net_minor' in object && 'r_hundredths' in object ? [] : [`${at}.${key}`]
    return /(^|_)r(_|$)|r_sum|rr_/.test(key) ? [`${at}.${key} (an R named apart from the figures above)`] : []
  })
  return [...own, ...Object.entries(object).flatMap(([key, child]) => rKeysWithoutMoney(child, `${at}.${key}`))]
}

describe('dollars lead, R follows — no R figure without its money beside it (R5)', () => {
  it('holds for the schema: every R property sits beside a net_minor', () => {
    const schema = z.toJSONSchema(StatsReportSchema) as Record<string, unknown>
    const shapes = (node: unknown): unknown[] => {
      if (Array.isArray(node)) return node.flatMap(shapes)
      if (node === null || typeof node !== 'object') return []
      const object = node as Record<string, unknown>
      const here = typeof object.properties === 'object' && object.properties !== null ? [Object.fromEntries(Object.keys(object.properties).map((key) => [key, true]))] : []
      return [...here, ...Object.values(object).flatMap(shapes)]
    }
    expect(shapes(schema).flatMap((shape) => rKeysWithoutMoney(shape))).toEqual([])
    expect(shapes(schema).some((shape) => 'r_hundredths' in (shape as object))).toBe(true)
  })

  it('holds for a report with every figure present, and the walk itself fails on an R alone', () => {
    // The even ones «Main» with a tag of his, so `main_tags` is walked too (HOUG-1, D-1027).
    const trades = Array.from({ length: 6 }, (_, index) => trade(D1, `09:0${String(index)}`, {
      net: index % 2 === 0 ? '3.00' : '-2.00', r: index % 2 === 0 ? '0.30' : '-0.20', setup: 'SP2L@1.0', mae_money: '-1.00',
      ...(index % 2 === 0 ? { setup_name: 'Main', tags: 'رسیدن با کندل قوی' } : {}),
    }))
    const report = statsOf(tables({ days: [day(D1, { net: '3.00', r_sum: '0.30', r_n: '6', r30_limit_bp: '500', r31_limit_bp: '1200' })], trades }), scope)
    expect(report.equity.max_drawdown).not.toBeNull()
    expect(report.main_tags).not.toEqual([])
    expect(StatsReportSchema.parse(report)).toEqual(report)
    expect(rKeysWithoutMoney(report)).toEqual([])
    expect(rKeysWithoutMoney({ cell: { r_hundredths: 30, r_n: 1 } })).toEqual(['$.cell.r_hundredths'])
    expect(rKeysWithoutMoney({ r_sum: 30 })).toHaveLength(1)
    // STATS-1C: an interval or a ratio's R with no money beside it is caught; a new R-named key is caught by name.
    expect(rKeysWithoutMoney({ ci: { r_low_hundredths: -10, r_high_hundredths: 40, n: 6 } })).toEqual(['$.ci.r_low_hundredths', '$.ci.r_high_hundredths'])
    expect(rKeysWithoutMoney({ ci: { net_hundredths: 5, r_low_hundredths: -10 } })).toEqual(['$.ci.r_low_hundredths']) // a ratio licenses no interval
    expect(rKeysWithoutMoney({ row: { rr_target: 200 } })).toHaveLength(1) // a planned ratio under any other name
    expect(rKeysWithoutMoney({ payoff: { r_hundredths: 150 } })).toEqual(['$.payoff.r_hundredths'])
    expect(rKeysWithoutMoney({ mean: { net_minor: 5, avg_r: 30 } })).toHaveLength(1)
    // PLAY-1A: a hypothetical mean passes only in a missed plan's row — never alone, never beside money.
    expect(rKeysWithoutMoney({ row: { target_n: 2, stop_n: 1, r_mean_hundredths: 83, r_low_hundredths: -100 } })).toEqual([])
    expect(rKeysWithoutMoney({ row: { n: 3, r_mean_hundredths: 83 } })).toEqual(['$.row.r_mean_hundredths (an R named apart from the figures above)'])
    expect(rKeysWithoutMoney({ row: { target_n: 2, stop_n: 1, net_minor: 5, r_mean_hundredths: 83 } })).toHaveLength(1)
  })

  it('holds for STATS-1C’s figures: the expectancy, its interval, the payoff and every play beside their money', () => {
    const trades = Array.from({ length: 6 }, (_, index) => trade(D1, `09:0${String(index)}`, { net: index % 2 === 0 ? '3.00' : '-2.00', r: index % 2 === 0 ? '0.30' : '-0.20', setup: index < 3 ? 'SP2L v1.0' : null, setup_name: index < 3 ? 'SP2L' : null, setup_version: index < 3 ? '1.0' : null }))
    const report = statsOf(tables({ days: [day(D1)], trades }), scope)
    expect(report.expectancy).toMatchObject({ n: 6, net_minor: 50, r_hundredths: 5, r_n: 6, r_unknown_n: 0 })
    expect(report.expectancy?.r_low_hundredths).not.toBeNull()
    expect(report.win_loss.payoff).toEqual({ net_hundredths: 150, r_hundredths: 150 })
    expect(report.plays.map((row) => [row.play, row.versions.map((version) => version.version)])).toEqual([['SP2L', ['1.0']], [null, []]])
    expect(rKeysWithoutMoney(report)).toEqual([])
  })
})
