import { describe, expect, it } from 'vitest'

import type { Card } from '../../../../shared/schemas/card.ts'
import { DEFAULT_RISK_PCT_BP, followDefault, initialDraft, opensAtDefault, riskDefaultOf } from './defaultRisk.ts'
import type { CardSeed } from '../kinds/types.ts'

/**
 * **The percent a new plan starts at, and when an untouched draft follows it** (RISK-FRAME-1, D-1207; the plan's §2.2,
 * Q1 = A). Written before the hook reads them, one case per transition (scope-warden's condition). The figures are test
 * numbers, not his (C14).
 *
 * Red-proofs, each against this file alone: the default above the account's limit; a draft he touched following; a saved
 * plan's own percent moved.
 */
describe('the default', () => {
  it('is the symbol’s figure where he framed one, never above the account’s limit — and says it came from the symbol', () => {
    expect(riskDefaultOf(50, 200)).toEqual({ bp: 50, fromSymbol: true })
    expect(riskDefaultOf(150, 100)).toEqual({ bp: 100, fromSymbol: true })
    expect(riskDefaultOf(75, null)).toEqual({ bp: 75, fromSymbol: true })
  })

  it('is 1.00 % with no frame, never above the account’s limit either, and no label (Q1 = A)', () => {
    expect(riskDefaultOf(null, 200)).toEqual({ bp: DEFAULT_RISK_PCT_BP, fromSymbol: false })
    expect(riskDefaultOf(null, 60)).toEqual({ bp: 60, fromSymbol: false })
    expect(riskDefaultOf(null, null)).toEqual({ bp: 100, fromSymbol: false })
  })

  it('is where a fresh draft starts', () => {
    expect(initialDraft('SHORT', 50)).toMatchObject({ direction: 'SHORT', riskPctBp: 50, riskInputMode: 'PERCENT', volumeLotsHundredths: null })
    expect(initialDraft().riskPctBp).toBe(100)
  })
})

describe('a draft follows its default only while it still reads it', () => {
  const fresh = initialDraft('LONG', 100)

  it('null → symbol: a symbol picked after the form opened moves the untouched 1.00 % to its 0.50 %', () => {
    expect(followDefault(fresh, 100, 50)).toEqual({ startedAt: 50, riskPctBp: 50 })
  })

  it('A → B after reset: the draft reset at A’s 0.50 % moves to B’s 0.75 %', () => {
    expect(followDefault(initialDraft('LONG', 50), 50, 75)).toEqual({ startedAt: 75, riskPctBp: 75 })
  })

  it('a late account: the account’s 0.80 % arriving after the form opened lowers the untouched 1.00 %', () => {
    expect(followDefault(fresh, riskDefaultOf(null, null).bp, riskDefaultOf(null, 80).bp)).toEqual({ startedAt: 80, riskPctBp: 80 })
  })

  it('a saved plan keeps its own percent: it never started at a default', () => {
    const saved = { id: 'card-1', risk_pct_bp: 120, volume_lots_hundredths: 5 } as const satisfies Partial<Card>
    expect(opensAtDefault(saved)).toBe(false)
    expect(followDefault({ ...fresh, riskPctBp: 120 }, null, 50)).toEqual({ startedAt: null, riskPctBp: null })
  })

  it('a percent he typed, or a size typed as money, stops the following for good', () => {
    expect(followDefault({ ...fresh, riskPctBp: 125 }, 100, 50)).toEqual({ startedAt: null, riskPctBp: null })
    expect(followDefault({ ...fresh, riskInputMode: 'MONEY' }, 100, 50)).toEqual({ startedAt: null, riskPctBp: null })
  })

  it('moves nothing while the default is the one it started at', () => {
    expect(followDefault(fresh, 100, 100)).toEqual({ startedAt: 100, riskPctBp: null })
  })

  it('a new card and an empty seed open at the default; a seed with its own size or percent does not', () => {
    expect(opensAtDefault(undefined)).toBe(true)
    const seeds: readonly CardSeed[] = [
      { symbol: 'XAUUSD', direction: 'SHORT' },
      { symbol: 'XAUUSD', volume_lots_hundredths: 5 },
      { symbol: 'XAUUSD', risk_pct_bp: 80 },
    ]
    expect(seeds.map(opensAtDefault)).toEqual([true, false, false])
  })
})
