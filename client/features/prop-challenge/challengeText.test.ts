import { describe, expect, it } from 'vitest'

import type { Challenge } from '../../../shared/prop-challenge/challenge.ts'
import { challengeParts } from './challengeText.ts'
import en from './locale/en.ts'

/**
 * **The header's challenge line** (PROP-2, D-677) — the owner check's own line, in English as the e2e reads it.
 *
 * Red-proofs, each against this file alone: what is reached shown through the veil; the target printed with R31 off
 * mistaken for the drawdown — each turned a case below red.
 */
const START: Challenge = {
  phase: '1', target_bp: 1_000, reached_tenths: 0, trading_days: 0, min_days: 5, total_dd: { limit_bp: 1_200, used_tenths: 0 }, breached: null,
}

describe('the challenge line', () => {
  it('says FeneFX’s first day as he wrote it', () => {
    expect(challengeParts(START, en, null)).toEqual(['Phase 1', 'target 10%', 'reached 0.0%', 'trading days 0 of 5', 'total drawdown 0.0% of 12%'])
  })

  it('signs what is reached, and veils it with the balance — the days, the target and the drawdown stay', () => {
    expect(challengeParts({ ...START, reached_tenths: 32, trading_days: 4 }, en, null)).toContain('reached +3.2%')
    expect(challengeParts({ ...START, reached_tenths: -4, total_dd: { limit_bp: 1_200, used_tenths: 4 } }, en, null)).toEqual(
      ['Phase 1', 'target 10%', 'reached −0.4%', 'trading days 0 of 5', 'total drawdown 0.4% of 12%'],
    )
    expect(challengeParts({ ...START, reached_tenths: 32 }, en, '••••')).toEqual(['Phase 1', 'target 10%', 'reached ••••%', 'trading days 0 of 5', 'total drawdown 0.0% of 12%'])
  })

  it('leaves out what is not set', () => {
    expect(challengeParts({ ...START, phase: 'funded', target_bp: null, min_days: null, total_dd: null }, en, null)).toEqual(['Funded', 'reached 0.0%', 'trading days 0'])
  })
})
