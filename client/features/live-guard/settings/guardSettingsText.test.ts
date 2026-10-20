import { describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS, GuardSettingsSchema } from '../../../../shared/schemas/guard-settings.ts'
import { parseGuardSettings, textsOf, type GuardSettingsTexts } from './guardSettingsText.ts'

/**
 * **What he types becomes the stored thresholds, or says which box is wrong** (5L-A-2). Validation only.
 *
 * Red-proofs, each against this file alone (seven): an empty box read as zero instead of off; the schema's ranges not
 * asked; a minute that is not on the clock taken; one end of the hours taken alone; only the first bad box marked; a
 * percentage read as a whole number; a stored minute shown without its leading zero — each turned a case below red.
 * 5L-B1, three more: the end of the broker's day read as a count; the profit lock's pair marked at no box; an unreadable
 * lock box echoed as a second refusal at the other — each turned a case below red. 5L-B2, two more: the most adds
 * read as a percentage; `0` adds shown as an empty box — each turned a case below red.
 */
const DEFAULTS: GuardSettingsTexts = {
  noStopSeconds: '60', revengeMinutes: '15', drawdownMax: '3.00', maxTrades: '', allowedFrom: '', allowedTo: '',
  budget: '2.00', lockTrigger: '2.00', lockLevel: '1.00', rollover: '', maxAdds: '2',
  ctxWith: '1.00', ctxRange: '0.75', ctxAgainst: '0.50', newsWeight: '0.50',
  propOpenRisk: '', propFloating: '', propBasis: 'balance_sod',
}
const typed = (overrides: Partial<GuardSettingsTexts>) => parseGuardSettings({ ...DEFAULTS, ...overrides }, true)

describe('the stored thresholds as text', () => {
  it('shows his current rules as he would type them, an off rule as an empty box', () => {
    expect(textsOf(DEFAULT_GUARD_SETTINGS)).toEqual(DEFAULTS)
    expect(textsOf({ ...DEFAULT_GUARD_SETTINGS, max_trades_per_day: 4, allowed_from_minute: 545, allowed_to_minute: 1_260, drawdown_max_bp: 25 })).toMatchObject({
      maxTrades: '4', allowedFrom: '09:05', allowedTo: '21:00', drawdownMax: '0.25',
    })
  })

  it('reads back exactly what it showed', () => {
    const mine = {
      no_stop_seconds: 45, revenge_minutes: 1_440, max_trades_per_day: 1_000, allowed_from_minute: 1_320, allowed_to_minute: 120, drawdown_max_bp: 10_000,
      budget_bp: 150, lock_trigger_bp: 10_000, lock_level_bp: 1, rollover_minute: 0, max_adds: 10, auto_record: 0 as const,
      ctx_with_bp: 9_500, ctx_range_bp: 0, ctx_against_bp: 2_500, news_weight_bp: 10_000,
      prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 1, prop_basis: 'equity_now' as const,
    }
    expect(parseGuardSettings(textsOf(mine), false)).toEqual({ ok: true, settings: mine })
    expect(parseGuardSettings(textsOf(DEFAULT_GUARD_SETTINGS), true)).toEqual({ ok: true, settings: DEFAULT_GUARD_SETTINGS })
  })

  /** 5L-B: the one switch is a tick beside the boxes — it is stored as 1 or 0, and no box holds it. */
  it('carries the automatic-recording tick as the stored switch, whatever the boxes hold', () => {
    expect(parseGuardSettings(textsOf(DEFAULT_GUARD_SETTINGS), false)).toEqual({ ok: true, settings: { ...DEFAULT_GUARD_SETTINGS, auto_record: 0 } })
    expect(DEFAULT_GUARD_SETTINGS.auto_record).toBe(1)
    expect(Object.keys(textsOf(DEFAULT_GUARD_SETTINGS))).not.toContain('autoRecord')
  })
})

/** CTX-1 (D-560): a weight is typed as he says it — `0.75` — and is never off, so an empty box is refused, not zero. */
describe('the size’s weights', () => {
  it('reads 0.75 as 7500 bp, 0 and 1 included, with no float on the way', () => {
    expect(typed({ ctxRange: '0.6', ctxAgainst: '0', ctxWith: '1' })).toMatchObject({ ok: true, settings: { ctx_range_bp: 6_000, ctx_against_bp: 0, ctx_with_bp: 10_000 } })
  })
  it.each([
    ['empty — a weight is never off', { newsWeight: '' }, 'newsWeight'],
    ['above 1.00', { ctxWith: '1.05' }, 'ctxWith'],
    ['negative', { ctxAgainst: '-0.5' }, 'ctxAgainst'],
    ['a third decimal', { ctxRange: '0.755' }, 'ctxRange'],
    ['a word', { ctxRange: 'half' }, 'ctxRange'],
  ])('refuses a weight %s, at its own box', (_label, texts, box) => {
    expect(typed(texts)).toEqual({ ok: false, refused: { [box]: true } })
  })
  it('shows a weight finer than a hundredth floored, as it would be saved', () => {
    expect(textsOf({ ...DEFAULT_GUARD_SETTINGS, ctx_range_bp: 6_234 }).ctxRange).toBe('0.62')
  })
})

describe('what he types', () => {
  it('takes an empty box as "off", never as zero', () => {
    expect(typed({ noStopSeconds: '', revengeMinutes: ' ', drawdownMax: '' })).toEqual({
      ok: true,
      settings: {
        no_stop_seconds: null, revenge_minutes: null, max_trades_per_day: null, allowed_from_minute: null, allowed_to_minute: null, drawdown_max_bp: null,
        budget_bp: 200, lock_trigger_bp: 200, lock_level_bp: 100, rollover_minute: null, max_adds: 2, auto_record: 1,
        ctx_with_bp: 10_000, ctx_range_bp: 7_500, ctx_against_bp: 5_000, news_weight_bp: 5_000,
        prop_open_risk_max_bp: null, prop_floating_loss_max_bp: null, prop_basis: 'balance_sod',
      },
    })
    expect(typed({ budget: '', lockTrigger: ' ', lockLevel: '' })).toMatchObject({ ok: true, settings: { budget_bp: null, lock_trigger_bp: null, lock_level_bp: null } })
  })

  /** Midnight is a time the broker's day can end at: `00:00` is minute 0, and only an empty box is "off". */
  it('takes the end of the broker’s day as a time, midnight included, and the budget and the lock as percentages', () => {
    expect(typed({ rollover: '00:00' })).toMatchObject({ ok: true, settings: { rollover_minute: 0 } })
    expect(typed({ rollover: '23:55' })).toMatchObject({ ok: true, settings: { rollover_minute: 1_435 } })
    expect(typed({ budget: '1.5', lockTrigger: '3', lockLevel: '3.00' })).toMatchObject({ ok: true, settings: { budget_bp: 150, lock_trigger_bp: 300, lock_level_bp: 300 } })
    expect(textsOf({ ...DEFAULT_GUARD_SETTINGS, rollover_minute: 0, budget_bp: 150 })).toMatchObject({ rollover: '00:00', budget: '1.50' })
  })

  /** No add at all is a rule he may set: `0` is a number, and only an empty box is "off". */
  it('takes the most adds as a count: none at all is 0, and an empty box is off', () => {
    expect(typed({ maxAdds: '0' })).toMatchObject({ ok: true, settings: { max_adds: 0 } })
    expect(typed({ maxAdds: '3' })).toMatchObject({ ok: true, settings: { max_adds: 3 } })
    expect(typed({ maxAdds: '' })).toMatchObject({ ok: true, settings: { max_adds: null } })
    expect(textsOf({ ...DEFAULT_GUARD_SETTINGS, max_adds: 0 }).maxAdds).toBe('0')
  })

  it('takes the hours on his own clock, with or without the leading zero, and a window across midnight', () => {
    expect(typed({ allowedFrom: '9:00', allowedTo: '21:00' })).toMatchObject({ ok: true, settings: { allowed_from_minute: 540, allowed_to_minute: 1_260 } })
    expect(typed({ allowedFrom: '22:00', allowedTo: '02:00' })).toMatchObject({ ok: true, settings: { allowed_from_minute: 1_320, allowed_to_minute: 120 } })
    expect(typed({ allowedFrom: '00:00', allowedTo: '23:59' })).toMatchObject({ ok: true, settings: { allowed_from_minute: 0, allowed_to_minute: 1_439 } })
  })

  it('takes a percentage at two decimals as basis points, with no float on the way', () => {
    expect(typed({ drawdownMax: '2.5' })).toMatchObject({ ok: true, settings: { drawdown_max_bp: 250 } })
    expect(typed({ drawdownMax: '0.01' })).toMatchObject({ ok: true, settings: { drawdown_max_bp: 1 } })
    expect(typed({ drawdownMax: '0.07' })).toMatchObject({ ok: true, settings: { drawdown_max_bp: 7 } })
  })

  it.each([
    ['a fraction of a second', { noStopSeconds: '45.5' }, { noStopSeconds: true }],
    ['a word', { revengeMinutes: 'soon' }, { revengeMinutes: true }],
    ['a negative count', { maxTrades: '-3' }, { maxTrades: true }],
    ['zero seconds, below the schema’s range', { noStopSeconds: '0' }, { noStopSeconds: true }],
    ['more seconds than the schema allows', { noStopSeconds: '3601' }, { noStopSeconds: true }],
    ['more minutes than a day', { revengeMinutes: '1441' }, { revengeMinutes: true }],
    ['a drawdown of nothing', { drawdownMax: '0' }, { drawdownMax: true }],
    ['a drawdown over the whole account', { drawdownMax: '100.01' }, { drawdownMax: true }],
    ['a third decimal', { drawdownMax: '3.005' }, { drawdownMax: true }],
    ['an hour that is not on the clock', { allowedFrom: '24:00', allowedTo: '21:00' }, { allowedFrom: true }],
    ['a minute that is not on the clock', { allowedFrom: '09:00', allowedTo: '21:60' }, { allowedTo: true }],
    ['a time with no minutes', { allowedFrom: '9', allowedTo: '21:00' }, { allowedFrom: true }],
    ['a start with no end', { allowedFrom: '09:00' }, { hours: true }],
    ['an end with no start', { allowedTo: '21:00' }, { hours: true }],
    ['a window of no length', { allowedFrom: '09:00', allowedTo: '9:00' }, { hours: true }],
    ['a budget of nothing', { budget: '0' }, { budget: true }],
    ['a budget over the whole account', { budget: '100.01' }, { budget: true }],
    ['a lock trigger with a third decimal', { lockTrigger: '2.005' }, { lockTrigger: true }],
    ['a lock that keeps more than its trigger', { lockTrigger: '2.00', lockLevel: '2.01' }, { lockLevel: true }],
    ['a lock trigger with no level', { lockLevel: '' }, { lockLevel: true }],
    ['a lock level with no trigger', { lockTrigger: '' }, { lockLevel: true }],
    ['an end of day that is not on the clock', { rollover: '24:00' }, { rollover: true }],
    ['an end of day typed as a number', { rollover: '0' }, { rollover: true }],
    ['more adds than the schema allows', { maxAdds: '11' }, { maxAdds: true }],
    ['half an add', { maxAdds: '1.5' }, { maxAdds: true }],
  ])('refuses %s, at its own box', (_name, texts, refused) => {
    expect(typed(texts)).toEqual({ ok: false, refused })
  })

  it('marks every bad box at once, not only the first', () => {
    expect(typed({ noStopSeconds: 'x', drawdownMax: '0', allowedFrom: '25:00' })).toEqual({
      ok: false, refused: { noStopSeconds: true, drawdownMax: true, allowedFrom: true },
    })
  })

  it('never hands on something the schema would refuse', () => {
    const samples = ['', '0', '1', '60', '3600', '3601', '1440', '1441', '1000', '1001', '0.01', '100', '100.01', '09:00', '9:00', '23:59', '24:00', 'x']
    for (const a of samples) for (const b of samples) {
      const parsed = parseGuardSettings({ noStopSeconds: a, revengeMinutes: b, drawdownMax: a, maxTrades: b, allowedFrom: a, allowedTo: b, budget: b, lockTrigger: a, lockLevel: b, rollover: a, maxAdds: b, ctxWith: a, ctxRange: b, ctxAgainst: a, newsWeight: b, propOpenRisk: a, propFloating: b, propBasis: 'balance_sod' }, true)
      if (parsed.ok) expect(GuardSettingsSchema.safeParse(parsed.settings).success).toBe(true)
      else expect(Object.keys(parsed.refused).length).toBeGreaterThan(0)
    }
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
