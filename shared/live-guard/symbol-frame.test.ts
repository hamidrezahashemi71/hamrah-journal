import { describe, expect, it } from 'vitest'

import { perTradeRiskMinor } from './budget.ts'
import type { Drawdown } from './day-figures.ts'
import { evaluate } from './evaluate.ts'
import { sizingStatusOf } from './sizing-status.ts'
import { effectiveRiskBp, type GuardInstrument } from './symbol-frame.ts'
import { deal, facts, firedFrom, GOLD, NOON, position } from './test-facts.ts'

/**
 * **The per-trade limit by symbol** (RISK-FRAME-1, D-1207; the plan's §2.1, §2.3) — on `test-facts.ts`' account: 10,000.00
 * at the day's start, the account's own limit 1 % → 100.00. The figures are test numbers, not his (C14).
 *
 *   INDEX   price scale 100, 1.00 per 1.00 of price per lot: 1 lot with a 60.00 stop risks 60.00
 *   gold    0.06 lot with a 10.00 stop risks 60.00 (`test-facts.ts`' 100.00 per point per lot)
 *
 * Red-proofs, each against this file alone: the symbol's figure used when it is ABOVE the account's; R4 judging a framed
 * symbol by the account's limit; R4 off where the account has no limit but a symbol has a frame.
 */
const INDEX: GuardInstrument = { price_scale: 100, value_per_unit_minor: 100, lot_step: 1, min_lot: 1, risk_per_trade_bp: null, day_loss_max_bp: null }
const framed = (gold: number | null, index: number | null): ReadonlyMap<string, GuardInstrument> =>
  new Map([['XAUUSD', { ...GOLD, risk_per_trade_bp: gold }], ['US500', { ...INDEX, risk_per_trade_bp: index }]])

const goldAt60 = position({ ticket: 'POSITION:386100001', volume_lots_hundredths: 6 })
const indexAt60 = position({ ticket: 'POSITION:386100002', symbol: 'US500', volume_lots_hundredths: 100, entry_scaled: 600_000, stop_scaled: 594_000 })
const alertsOf = (rule: string, seen: ReturnType<typeof facts>) => evaluate(seen, firedFrom([])).alerts.filter((alert) => alert.rule === rule)

describe('the per-trade limit on a symbol', () => {
  it('is the smaller of the symbol’s and the account’s; a side not set drops out; neither set is off', () => {
    expect(effectiveRiskBp(50, 100)).toBe(50)
    expect(effectiveRiskBp(150, 100)).toBe(100)
    expect(effectiveRiskBp(null, 100)).toBe(100)
    expect(effectiveRiskBp(50, null)).toBe(50)
    expect(effectiveRiskBp(null, null)).toBeNull()
  })

  it('is money of the day-start balance, halved while R8 is active — and the account’s own where no symbol is named', () => {
    const seen = facts({ instruments: framed(150, 50) })
    const figures = evaluate(seen, []).figures
    if (figures === null) throw new Error('the fixture reads its day')
    const active: Drawdown = { peak_balance_minor: 1_000_000, drawdown_minor: 0, active: true }
    expect(perTradeRiskMinor(seen, figures, null, 'US500')).toBe(5_000)
    expect(perTradeRiskMinor(seen, figures, null, 'XAUUSD')).toBe(10_000)
    expect(perTradeRiskMinor(seen, figures, null, 'EURUSD')).toBe(10_000)
    expect(perTradeRiskMinor(seen, figures, null, null)).toBe(10_000)
    expect(perTradeRiskMinor(seen, figures, active, 'US500')).toBe(2_500)
    expect(perTradeRiskMinor(facts({ instruments: framed(null, 75), limits: { risk_pct_max_bp: null } }), figures, active, 'US500')).toBe(3_700)
  })
})

describe('R4 by the symbol’s limit', () => {
  it('judges the index by its 0.50 % while gold keeps the account’s 1 %: the same 60.00 fires on one only', () => {
    expect(alertsOf('R4', facts({ positions: [goldAt60, indexAt60], instruments: framed(null, 50) }))).toEqual([{
      rule: 'R4', level: 2, subject: '386100002', step: 0,
      measured: { symbol: 'US500', direction: 'LONG', positions: 1, risk_minor: 6_000, limit_minor: 5_000, halved_by_drawdown: 0 },
    }])
  })

  it('never lets a symbol’s figure above the account’s widen it', () => {
    const big = position({ ticket: 'POSITION:386100003', volume_lots_hundredths: 11 })
    expect(alertsOf('R4', facts({ positions: [big], instruments: framed(150, null) }))).toMatchObject([{ measured: { risk_minor: 11_000, limit_minor: 10_000 } }])
  })

  it('stays on for a framed symbol where the account has no limit, and off for the symbols without one', () => {
    const seen = facts({ positions: [goldAt60, indexAt60], instruments: framed(null, 50), limits: { risk_pct_max_bp: null } })
    expect(alertsOf('R4', seen).map((alert) => alert.measured.symbol)).toEqual(['US500'])
    expect(alertsOf('R4', facts({ positions: [goldAt60, indexAt60], instruments: framed(null, null), limits: { risk_pct_max_bp: null } }))).toEqual([])
  })
})

describe('«پنل» and R11 by the symbol’s limit', () => {
  /** 100,000.00 at the day's start, a 2 % budget: gold framed at 0.50 % → 500.00 per trade, the account's 1 % 1,000.00. */
  const SOD = 10_000_000
  const opening = deal({ entry: 'IN', position_id: 7, ticket: 'DEAL:70', volume_lots_hundredths: 50, broker_time_unix: NOON - 600 })
  const leg = position({ ticket: 'POSITION:7', volume_lots_hundredths: 50, opened_broker_time_unix: NOON - 600 })
  const day = (gold: number | null) => facts({ sod_minor: SOD, positions: [leg], deals: [opening], instruments: framed(gold, null), settings: { budget_bp: 200 } })

  it('sizes a fresh leg’s allowance by its symbol’s limit', () => {
    expect(evaluate(day(50), []).pyramids?.fresh.map((one) => one.allowed_risk_minor)).toEqual([50_000])
    expect(evaluate(day(null), []).pyramids?.fresh.map((one) => one.allowed_risk_minor)).toEqual([100_000])
  })

  it('hands the panel each symbol’s per-trade figure beside the account’s', () => {
    const seen = day(50)
    const status = sizingStatusOf(seen, evaluate(seen, []), false, null, [opening])
    expect(status?.per_trade_minor).toBe(100_000)
    const noDay = { day_cap_minor: null, day_loss_minor: null, open_risk_minor: null }
    expect(status?.symbols).toEqual([{ symbol: 'XAUUSD', per_trade_minor: 50_000, ...noDay }, { symbol: 'US500', per_trade_minor: 100_000, ...noDay }])
  })
})
