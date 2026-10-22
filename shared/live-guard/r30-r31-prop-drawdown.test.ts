import { describe, expect, it } from 'vitest'

import { evaluate } from './evaluate.ts'
import type { Alert, Fired } from './facts.ts'
import { DAY_START, facts, firedFrom, position } from './test-facts.ts'

/**
 * **R30 «افت روزانهٔ پراپ» and R31 «افت کل پراپ»** (PROP-2, D-676) — the rows the guard writes. Worked on
 * `test-facts.ts`' account: daily 5 % of 10,000.00 → 500.00 (60 % 300.00, 80 % 400.00); total 12 % of the initial
 * 10,000.00 → 1,200.00 (60 % 720.00, 80 % 960.00).
 *
 * Red-proofs, each against this file alone: `step` held at 0 so a re-fire collides with the first row; the frozen
 * basis row given level 2, so it would page; R31 judged with its setting off — each turned a case below red.
 */
const CEILINGS = { prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1_200 }

type Facts = Parameters<typeof facts>[0]
function judged(over: Facts = {}, fired: readonly Fired[] = []): Alert[] {
  return evaluate(facts({ ...over, settings: { ...CEILINGS, ...over.settings } }), fired).alerts.filter((alert) => alert.rule === 'R30' || alert.rule === 'R31')
}
const rows = (alerts: readonly Alert[], rule: 'R30' | 'R31') =>
  alerts.filter((alert) => alert.rule === rule).map(({ level, subject, step, measured }) => ({ level, subject, step, state: measured.state }))

describe('R30 — the day’s drawdown against the firm’s limit', () => {
  it.each([
    ['59 %', -29_500, []],
    ['60 %', -30_000, [{ level: 2, subject: '', step: 0, state: 'l2' }]],
    ['80 %', -40_000, [{ level: 3, subject: '', step: 0, state: 'l3' }]],
    ['100 %', -50_000, [{ level: 3, subject: '', step: 0, state: 'breach' }]],
  ])('at %s of the limit, from a quiet day', (_label, floating, expected) => {
    expect(rows(judged({ floating_minor: floating }), 'R30')).toEqual(expected)
  })

  it('carries the figure, the limit and where its basis came from', () => {
    const alerts = judged({ floating_minor: -30_000, settings: { prop_total_dd_max_bp: null } })
    expect(alerts).toHaveLength(1)
    expect(alerts[0]?.measured).toEqual({
      state: 'l2', used_minor: 30_000, limit_bp: 500, limit_minor: 50_000, base_minor: 1_000_000, basis: 'equity_sod', basis_from: 'balance',
    })
  })

  it('writes one row per change of state, its step the rows so far — and none twice', () => {
    const first = judged({ floating_minor: -30_000 })
    const fired = firedFrom(first)
    expect(judged({ floating_minor: -31_000 }, fired)).toEqual([])
    const second = judged({ floating_minor: -50_000 }, fired)
    expect(rows(second, 'R30')).toEqual([{ level: 3, subject: '', step: 1, state: 'breach' }])
    // Back under 55 % of the limit — «برگشت», level 1, so it may fire again.
    expect(rows(judged({ floating_minor: 0 }, [...fired, ...firedFrom(second)]), 'R30')).toEqual([{ level: 1, subject: '', step: 2, state: 'ok' }])
  })

  it('says «نامعلوم» once at level 1 with its reason when the start equity cannot be known', () => {
    const unknown = judged({ positions: [position({ opened_broker_time_unix: DAY_START - 60 })] })
    expect(rows(unknown, 'R30')).toEqual([{ level: 1, subject: '', step: 0, state: 'unknown' }])
    expect(unknown.find((alert) => alert.rule === 'R30')?.measured.reason).toBe('carried-over')
    expect(judged({ positions: [position({ opened_broker_time_unix: DAY_START - 60 })] }, firedFrom(unknown))).toEqual([])
  })

  it('freezes the first read’s equity in a quiet row of its own, written once', () => {
    const over = { positions: [position({ opened_broker_time_unix: DAY_START - 60 })], floating_minor: -1_000, now: DAY_START + 20 }
    const first = judged(over)
    expect(rows(first, 'R30')).toEqual([{ level: 1, subject: 'basis', step: 0, state: undefined }])
    expect(first[0]?.measured).toEqual({ basis_minor: 999_000, seconds_after_midnight: 20 })
    expect(judged({ ...over, now: DAY_START + 40 }, firedFrom(first))).toEqual([])
  })

  it('is silent with its setting off, at any figure', () => {
    expect(rows(judged({ floating_minor: -90_000, settings: { prop_daily_dd_max_bp: null } }), 'R30')).toEqual([])
  })
})

describe('R31 — the total drawdown against the firm’s limit', () => {
  it.each([
    ['59 %', -70_800, []],
    ['60 %', -72_000, [{ level: 2, subject: '', step: 0, state: 'l2' }]],
    ['80 %', -96_000, [{ level: 3, subject: '', step: 0, state: 'l3' }]],
    ['100 %', -120_000, [{ level: 3, subject: '', step: 0, state: 'breach' }]],
  ])('at %s of the limit, static from the initial balance', (_label, floating, expected) => {
    expect(rows(judged({ floating_minor: floating, settings: { prop_daily_dd_max_bp: null } }), 'R31')).toEqual(expected)
  })

  it('carries its mode', () => {
    expect(judged({ floating_minor: -72_000, settings: { prop_daily_dd_max_bp: null, prop_total_dd_mode: 'trailing' } })[0]?.measured).toMatchObject({ state: 'l2', mode: 'trailing' })
  })

  it('is silent with its setting off, and unavailable with today unread', () => {
    expect(rows(judged({ floating_minor: -200_000, settings: { prop_total_dd_max_bp: null } }), 'R31')).toEqual([])
    // Off is an answer, not a gap: never said as «unavailable» on screen.
    expect(evaluate(facts({ settings: { prop_daily_dd_max_bp: null, prop_total_dd_max_bp: null } }), []).unavailable).not.toContain('R31')
    // Today unread: R30 has no day's start; a static R31 needs only the equity and the initial balance, a trailing one a peak.
    const unread = evaluate(facts({ today: 'unread', settings: CEILINGS }), [])
    expect(unread.unavailable).toContain('R30')
    expect(unread.unavailable).not.toContain('R31')
    expect(evaluate(facts({ today: 'unread', history: null, settings: { ...CEILINGS, prop_total_dd_mode: 'trailing' } }), []).unavailable).toContain('R31')
  })
})

describe('R15 — the day’s numbers carry the firm’s ceilings', () => {
  it('freezes their percentages, the basis and the mode, and the money when the base holds all day', () => {
    const r15 = evaluate(facts({ settings: { ...CEILINGS, budget_bp: 200 } }), []).alerts.find((alert) => alert.rule === 'R15')
    expect(r15?.measured).toMatchObject({
      prop_daily_dd_max_bp: 500, prop_daily_dd_basis: 'equity_sod', prop_daily_dd_limit_minor: 50_000,
      prop_total_dd_max_bp: 1_200, prop_total_dd_mode: 'static', prop_total_dd_limit_minor: 120_000,
    })
    const trailing = evaluate(facts({ settings: { ...CEILINGS, prop_total_dd_mode: 'trailing' } }), []).alerts.find((alert) => alert.rule === 'R15')
    expect(trailing?.measured).not.toHaveProperty('prop_total_dd_limit_minor')
    expect(trailing?.measured).toMatchObject({ prop_total_dd_mode: 'trailing' })
  })
})
