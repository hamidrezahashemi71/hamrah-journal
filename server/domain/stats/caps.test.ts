import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT } from '../../../shared/source-files.ts'
import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

/**
 * **Drawdown against the account's own caps** (STATS-1C B1, D-987), worked by hand from datasets as the CSV holds them.
 * R30 5 % of the day's start basis, R31 12 % of the initial balance (10,000.00): caps 500.00 and 1,200.00. Red-proofs,
 * each against this file alone: an unmeasured day read as no drawdown; the overlap's bound dropped; a second balance
 * read in `caps.ts`; R31 trailing measured from a day-granular peak (data-integrity-reviewer S1, both directions); the
 * share rounded to the cap; the limit read from the range's rows only.
 */
const D1 = '2026-10-20'
const D2 = '2026-10-21'
const scope = { account: ACCOUNT, from: D1, to: D2 }
const ON = { r30_limit_bp: '500', r31_limit_bp: '1200' }
/** A flat day whose one position closed at −50.00 after its worst at −80.00: lowest equity 9,920.00, exactly. */
const measuredDay = day(D1, { ...ON, net: '-50.00', pnl_day: '-50.00', balance_end: '9950.00' })
const measuredTrade = trade(D1, '09:00', { net: '-50.00', mae_money: '-80.00' })

describe('the drawdown bars', () => {
  it('are off when the rule is off', () => {
    expect(statsOf(tables({ days: [day(D1)], trades: [trade(D1, '09:00', { net: '5.00' })] }), scope).caps).toEqual({ daily: { state: 'off' }, total: { state: 'off' } })
  })

  it('measure the worst day by its lowest equity against each cap — 80.00 of 500.00 and of 1,200.00', () => {
    const report = statsOf(tables({ days: [measuredDay], trades: [measuredTrade] }), scope)
    expect(report.caps.daily).toEqual({ state: 'measured', limit_bp: 500, day: D1, used_minor: 8000, cap_minor: 50_000, used_bp: 1600, bound: false, measured_n: 1, unmeasured_n: 0 })
    // 80.00 ÷ 1,200.00 = 6.667 % → 666 bp, floored (m3: the share never rounds up to the cap)
    expect(report.caps.total).toEqual({ state: 'measured', limit_bp: 1200, day: D1, used_minor: 8000, cap_minor: 120_000, used_bp: 666, bound: false, measured_n: 1, unmeasured_n: 0 })
  })

  it('count a day with no reading as unmeasured — never as no drawdown — and say so when none was measured', () => {
    const unread = day(D2, { ...ON, net: '-200.00', balance_start: '9950.00', pnl_day: '-200.00', balance_end: '9750.00' })
    const report = statsOf(tables({ days: [measuredDay, unread], trades: [measuredTrade, trade(D2, '09:00', { net: '-200.00' })] }), scope)
    expect(report.caps.daily).toMatchObject({ state: 'measured', day: D1, measured_n: 1, unmeasured_n: 1 })
    const onlyUnread = statsOf(tables({ days: [day(D1, { ...ON, net: '-200.00', pnl_day: '-200.00', balance_end: '9800.00' })], trades: [trade(D1, '09:00', { net: '-200.00' })] }), scope)
    expect(onlyUnread.caps.daily).toEqual({ state: 'unmeasured', limit_bp: 500, unmeasured_n: 1 })
  })

  it('carry the overlap’s bound — the drawdown is at most this — and judge a day with no positive base as unmeasured', () => {
    const overlap = day(D1, { ...ON, net: '-20.00', pnl_day: '-20.00', balance_end: '9980.00' })
    const both = [
      trade(D1, '09:00', { net: '-10.00', mae_money: '-30.00', closed_at: '2026-10-20T09:30:00.000Z' }),
      trade(D1, '09:10', { net: '-10.00', mae_money: '-40.00', closed_at: '2026-10-20T09:40:00.000Z' }),
    ]
    // Worst case of the two readings added: 10,000.00 − 30.00 − 40.00 = 9,930.00 → 70.00 used.
    expect(statsOf(tables({ days: [overlap], trades: both }), scope).caps.daily).toMatchObject({ state: 'measured', used_minor: 7000, bound: true })
    const broke = day(D1, { ...ON, initial_balance: '0.00', balance_start: '0.00', balance_end: '0.00' })
    expect(statsOf(tables({ days: [broke] }), scope).caps.total).toEqual({ state: 'unmeasured', limit_bp: 1200, unmeasured_n: 1 })
  })

  it('do not measure R31 trailing at all — any day-granular peak reads a drawdown too high or too low (S1, twice)', () => {
    const TRAIL = { ...ON, r31_mode: 'trailing' }
    const TRAILING = { state: 'trailing', limit_bp: 1200 }
    // A dip of −100.00, then a close at +1,500.00: the day-end peak against the dip would read a 1,600.00 breach.
    const late = day(D1, { ...TRAIL, net: '1500.00', pnl_day: '1500.00', balance_end: '11500.00' })
    expect(statsOf(tables({ days: [late], trades: [trade(D1, '09:00', { net: '1500.00', mae_money: '-100.00' })] }), scope).caps.total).toEqual(TRAILING)
    // +500.00, then −600.00: the trail stood at 10,500.00; a day-end walk sees 100.00. And the next day, a fall to
    // 9,700.00 read from the day-end peak 10,000.00 says 25 % where MetaTrader's trail says 800.00 of 1,260.00 ≈ 63 %.
    const given = day(D1, { ...TRAIL, net: '-100.00', pnl_day: '-100.00', balance_end: '9900.00' })
    const next = day(D2, { ...TRAIL, net: '-200.00', balance_start: '9900.00', pnl_day: '-200.00', balance_end: '9700.00' })
    const trades = [
      trade(D1, '09:00', { net: '500.00', mae_money: '0.00' }), trade(D1, '10:00', { net: '-600.00', mae_money: '-600.00' }),
      trade(D2, '09:00', { net: '-200.00', mae_money: '-200.00' }),
    ]
    expect(statsOf(tables({ days: [given, next], trades }), scope).caps.total).toEqual(TRAILING)
    // Static R31 on the same days is measured: 10,000.00 − the lowest of 9,900.00 (D1: 10,500.00 − 600.00) and
    // 9,700.00 = 300.00 of 1,200.00 → 25.00 %, on D2.
    const staticDays = [day(D1, { ...ON, net: '-100.00', pnl_day: '-100.00', balance_end: '9900.00' }), day(D2, { ...ON, net: '-200.00', balance_start: '9900.00', pnl_day: '-200.00', balance_end: '9700.00' })]
    expect(statsOf(tables({ days: staticDays, trades }), scope).caps.total).toMatchObject({ state: 'measured', day: D2, used_minor: 30_000, used_bp: 2500 })
    // Trailing with R31 off is off, as any rule off is.
    expect(statsOf(tables({ days: [day(D1, { r31_mode: 'trailing' })] }), scope).caps.total).toEqual({ state: 'off' })
  })

  it('floor the share, so the cap reached is 100.00 % and a day just under it is not', () => {
    // 500.10 of 5 % of 10,002.40 = 500.12: 99.996 % — rounded it would read the breach line.
    const near = day(D1, { ...ON, initial_balance: '10002.40', balance_start: '10002.40', net: '-500.10', pnl_day: '-500.10', balance_end: '9502.30' })
    expect(statsOf(tables({ days: [near], trades: [trade(D1, '09:00', { net: '-500.10', mae_money: '-500.10' })] }), scope).caps.daily)
      .toMatchObject({ used_minor: 50_010, cap_minor: 50_012, used_bp: 9999 })
  })

  it('read the limits as Settings stand even when the range holds no day (m1): on, and nothing measured', () => {
    const before = day('2026-10-19', ON)
    expect(statsOf(tables({ days: [before] }), scope).caps).toEqual({
      daily: { state: 'unmeasured', limit_bp: 500, unmeasured_n: 0 },
      total: { state: 'unmeasured', limit_bp: 1200, unmeasured_n: 0 },
    })
  })

  it('read nothing but the curve’s own readings (scope-warden’s must-fix: no second balance read)', () => {
    const imports = [...readFileSync(join(ROOT, 'server/domain/stats/caps.ts'), 'utf8').matchAll(/^import\s[^'"]*['"]([^'"]+)['"]/gm)].map((match) => match[1])
    expect(imports).toEqual(['../../../shared/risk.ts', '../../../shared/schemas/stats-layout.ts', './equity.ts'])
  })
})
