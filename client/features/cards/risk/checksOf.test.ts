import { describe, expect, it } from 'vitest'

import { checksOf } from './PositionNotes.tsx'
import type { RiskDerived, RiskDraft } from './types.ts'

/**
 * **The plan form's, the trade form's and the calculator's ceiling on a framed symbol** (RISK-FRAME-1, D-1207): the
 * smaller of the instrument's per-trade figure and the account's — the limit R4, S3 and «پنل» judge it by, read in one
 * place for all three forms. The account's 1.00 %, a position risking 0.80 % as printed; the figures are test numbers (C14).
 *
 * Red-proof, against this file alone: `checksOf` judging by the account's thresholds alone.
 */
const GOLD = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const DRAFT: RiskDraft = {
  direction: 'LONG', entryScaled: 415_000, stopScaled: 414_000, targetScaled: null, volumeLotsHundredths: 8, riskPctBp: 80, riskInputMode: 'PERCENT',
}
const DERIVED: RiskDerived = { riskActualMinor: 8_000, riskActualPctBp: 80, rrHundredths: null, refusal: null }
const THRESHOLDS = { riskPctMaxBp: 100, rrMinHundredths: null }
const riskOf = (riskPerTradeBp: number | null) =>
  checksOf({ instrument: { ...GOLD, risk_per_trade_bp: riskPerTradeBp }, draft: DRAFT, derived: DERIVED, balanceMinor: 1_000_000 }, THRESHOLDS).risk

describe('the position checks on a framed symbol', () => {
  it('judge 0.80 % against the symbol’s 0.50 %, and within the account’s 1.00 % where the symbol has none or a wider one', () => {
    expect(riskOf(50)).toMatchObject({ state: 'broken' })
    expect(riskOf(null)).toEqual({ state: 'within', limit: 100, actual: 80 })
    expect(riskOf(150)).toEqual({ state: 'within', limit: 100, actual: 80 })
  })
})
