import { describe, expect, it } from 'vitest'

import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import { sizingAnswer } from './sizingAnswer.ts'

/**
 * **«پنل» sizes a symbol by its own per-trade figure** (RISK-FRAME-1, D-1207; the plan's §2.3) — the one R4 and R11 judge it
 * by, so the panel and the form never disagree. On `sizingAnswer.test.ts`' account: 2,000.00 of room, the account's
 * 1,000.00 per trade; gold 100.00 per 1.00 of price per lot. The figures are test numbers, not his (C14).
 *
 * Red-proof, against this file alone: the panel sizing by the account's figure where its symbol has its own.
 */
const GOLD = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const BUDGET: BudgetStatus = {
  budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 },
  lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 0 } },
}
const sizing = (symbols?: SizingStatus['symbols']): SizingStatus => ({
  per_trade_minor: 100_000, rr_min_hundredths: null, max_adds: 2, pyramids: [], lock_stops: null, commissions: {}, ...(symbols === undefined ? {} : { symbols }),
})
const allowed = (status: SizingStatus, symbol = 'XAUUSD') => sizingAnswer({
  budget: BUDGET, sizing: status, symbol, direction: 'LONG', instrument: GOLD, entryScaled: 415_000, stopScaled: 414_000, targetScaled: null,
  fixedExitPlan: false, setupRrMinHundredths: null, weightBp: 10_000, prop: null,
}).allowed_minor

describe('the panel’s per-trade figure', () => {
  it('is its symbol’s own where the status carries one, else the account’s', () => {
    const framed = sizing([{ symbol: 'XAUUSD', per_trade_minor: 50_000 }, { symbol: 'US500', per_trade_minor: 100_000 }])
    expect(allowed(framed)).toBe(50_000)
    expect(allowed(framed, 'EURUSD')).toBe(100_000)
    expect(allowed(sizing())).toBe(100_000)
  })
})
