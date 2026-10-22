import { describe, expect, it } from 'vitest'

import { challengeOf, type ChallengeInput } from './challenge.ts'

/**
 * **The challenge's progress on the header** (PROP-2, D-677). FeneFX 10K: target 10 %, 5 trading days, total 12 %.
 * The archived cup-96938 is the second case: 100,000.00 down to 99,628.00 — −0.372 %, said −0.4 % and 0.4 % of 12 %.
 *
 * Red-proofs, each against this file alone: a gain rounded up in his favour; a day counted twice; the static breach
 * compared with `>` instead of `≥`; the banner kept on an archived account — each turned a case below red.
 */
const FENEFX: ChallengeInput = {
  phase: '1', target_bp: 1_000, min_days: 5, total_dd_bp: 1_200, initial_minor: 1_000_000, balance_minor: 1_000_000,
  trading_days: [], breach: null, archived: false,
}

describe('the challenge, as the header says it', () => {
  it('starts at nothing reached and no trading day', () => {
    expect(challengeOf(FENEFX)).toEqual({
      phase: '1', target_bp: 1_000, reached_tenths: 0, trading_days: 0, min_days: 5, total_dd: { limit_bp: 1_200, used_tenths: 0 }, breached: null,
    })
  })

  it('reads a gain rounded down and a loss rounded up — never in his favour', () => {
    expect(challengeOf({ ...FENEFX, balance_minor: 1_032_090 }).reached_tenths).toBe(32)
    expect(challengeOf({ ...FENEFX, initial_minor: 10_000_000, balance_minor: 9_962_800 })).toMatchObject({ reached_tenths: -4, total_dd: { used_tenths: 4 } })
  })

  it('counts each broker day once', () => {
    expect(challengeOf({ ...FENEFX, trading_days: ['2026-10-26', '2026-10-27', '2026-10-27'] }).trading_days).toBe(2)
  })

  it('has no drawdown figure with R31 off, and no percentage of nothing', () => {
    expect(challengeOf({ ...FENEFX, total_dd_bp: null }).total_dd).toBeNull()
    expect(challengeOf({ ...FENEFX, initial_minor: 0, balance_minor: 0 })).toMatchObject({ reached_tenths: null, total_dd: { used_tenths: null } })
  })
})

describe('the breach — the simulation rule', () => {
  it('is the guard’s first breach row when there is one', () => {
    expect(challengeOf({ ...FENEFX, breach: { rule: 'R30', broker_day: '2026-10-27' } }).breached).toEqual({ rule: 'R30', broker_day: '2026-10-27' })
  })

  it('is the static figure at its limit, exactly — not a cent short', () => {
    expect(challengeOf({ ...FENEFX, balance_minor: 880_001 }).breached).toBeNull()
    expect(challengeOf({ ...FENEFX, balance_minor: 880_000 }).breached).toEqual({ rule: 'R31', broker_day: null })
  })

  it('is no longer said once he has archived the account', () => {
    expect(challengeOf({ ...FENEFX, balance_minor: 800_000, breach: { rule: 'R30', broker_day: '2026-10-27' }, archived: true }).breached).toBeNull()
  })
})
