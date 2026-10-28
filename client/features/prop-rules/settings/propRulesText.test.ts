import { describe, expect, it } from 'vitest'

import { DEFAULT_PROP_RULES, PropRulesSchema } from '../../../../shared/schemas/guard-settings.ts'
import { parsePropRules, propTextsOf, type PropRulesTexts } from './propRulesText.ts'

/**
 * **What he types into «قوانین پراپ» becomes the stored rules, or says which box is wrong** (PROP-1, D-644; PROP-2,
 * D-672). Validation only. PROP-1's two cases are `guardSettingsText.test.ts`' own, moved here word for word with their
 * fields (D-679).
 *
 * Red-proofs, each against this file alone: the least trading days read as a percentage; the phase «بدون چالش» stored
 * as a phase; a refused ceiling marked at no box — each turned a case below red.
 */
const DEFAULTS: PropRulesTexts = {
  propOpenRisk: '', propFloating: '', propBasis: 'balance_sod',
  dailyDd: '', dailyBasis: 'equity_sod', totalDd: '', totalMode: 'static', phase: 'none', target: '', minDays: '',
  worstDd: '', safety: '1.50', chanceAgain: 0, allowedSetups: null,
}
const typed = (overrides: Partial<PropRulesTexts>) => parsePropRules({ ...DEFAULTS, ...overrides })

describe('the stored prop rules as text', () => {
  it('shows every rule off as an empty box, and reads back exactly what it showed', () => {
    expect(propTextsOf(DEFAULT_PROP_RULES)).toEqual(DEFAULTS)
    const fenefx = {
      prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 1, prop_basis: 'equity_now' as const,
      prop_daily_dd_max_bp: 500, prop_daily_dd_basis: 'balance_sod' as const, prop_total_dd_max_bp: 1_200, prop_total_dd_mode: 'trailing' as const,
      prop_phase: 'funded' as const, prop_target_bp: 1_000, prop_min_trading_days: 5,
      strategy_max_dd_r_hundredths: 1_100, survival_safety_hundredths: 150, prop_chance_again: 0 as const, allowed_setups: ['SP2L'],
    }
    expect(parsePropRules(propTextsOf(fenefx))).toEqual({ ok: true, settings: fenefx })
  })
})

/** PROP-1 (D-644): the prop firm's two limits are percentages like the budget — empty is off — and the basis is a choice. */
describe('the prop rules', () => {
  it('reads 2.00 and 1.5 as basis points, empty as off, and carries the basis as chosen', () => {
    expect(typed({ propOpenRisk: '2.00', propFloating: '1.5', propBasis: 'equity_now' })).toMatchObject({
      ok: true, settings: { prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 150, prop_basis: 'equity_now' },
    })
    expect(typed({})).toMatchObject({ ok: true, settings: { prop_open_risk_max_bp: null, prop_floating_loss_max_bp: null, prop_basis: 'balance_sod' } })
  })

  it.each([
    ['zero', { propOpenRisk: '0' }, 'propOpenRisk'],
    ['over 100', { propFloating: '100.01' }, 'propFloating'],
    ['a word', { propOpenRisk: 'two' }, 'propOpenRisk'],
  ])('refuses a limit of %s, at its own box', (_label, texts, box) => {
    expect(typed(texts)).toEqual({ ok: false, refused: { [box]: true } })
  })
})

/** PROP-2 (D-672): the firm's ceilings and the challenge — FeneFX's 5 / 12 / 10 / 5 as he types them. */
describe('the firm’s ceilings and the challenge', () => {
  it('reads FeneFX’s rules as basis points and a count, with the bases and the phase as chosen', () => {
    expect(typed({ dailyDd: '5', totalDd: '12', target: '10', minDays: '5', phase: '1' })).toEqual({
      ok: true,
      settings: { ...DEFAULT_PROP_RULES, prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1_200, prop_target_bp: 1_000, prop_min_trading_days: 5, prop_phase: '1' },
    })
    expect(typed({ dailyBasis: 'balance_sod', totalMode: 'trailing' })).toMatchObject({ ok: true, settings: { prop_daily_dd_basis: 'balance_sod', prop_total_dd_mode: 'trailing' } })
  })

  it('stores «no challenge» as no phase at all', () => {
    expect(typed({ phase: 'none' })).toMatchObject({ ok: true, settings: { prop_phase: null } })
  })

  it.each([
    ['a daily drawdown of nothing', { dailyDd: '0' }, 'dailyDd'],
    ['a total drawdown over the whole account', { totalDd: '100.01' }, 'totalDd'],
    ['a target with a third decimal', { target: '10.005' }, 'target'],
    ['half a trading day', { minDays: '4.5' }, 'minDays'],
    ['no trading day at all', { minDays: '0' }, 'minDays'],
    ['more trading days than a year', { minDays: '366' }, 'minDays'],
  ])('refuses %s, at its own box', (_label, texts, box) => {
    expect(typed(texts)).toEqual({ ok: false, refused: { [box]: true } })
  })

  it('never hands on something the schema would refuse', () => {
    const samples = ['', '0', '1', '5', '12', '100', '100.01', '365', '366', '4.5', 'x']
    for (const a of samples) for (const b of samples) {
      const parsed = typed({ dailyDd: a, totalDd: b, target: a, minDays: b, propOpenRisk: b, propFloating: a })
      if (parsed.ok) expect(PropRulesSchema.safeParse(parsed.settings).success).toBe(true)
      else expect(Object.keys(parsed.refused).length).toBeGreaterThan(0)
    }
  })
})
