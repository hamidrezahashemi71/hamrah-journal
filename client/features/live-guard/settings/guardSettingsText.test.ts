import { describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS, GuardSettingsSchema } from '../../../../shared/schemas/guard-settings.ts'
import { parseGuardSettings, textsOf, type GuardSettingsTexts } from './guardSettingsText.ts'

/**
 * **What he types becomes the stored thresholds, or says which box is wrong** (5L-A-2). Validation only.
 *
 * Red-proofs, each against this file alone (seven): an empty box read as zero instead of off; the schema's ranges not
 * asked; a minute that is not on the clock taken; one end of the hours taken alone; only the first bad box marked; a
 * percentage read as a whole number; a stored minute shown without its leading zero — each turned a case below red.
 */
const DEFAULTS: GuardSettingsTexts = { noStopSeconds: '60', revengeMinutes: '15', drawdownMax: '3.00', maxTrades: '', allowedFrom: '', allowedTo: '' }
const typed = (overrides: Partial<GuardSettingsTexts>) => parseGuardSettings({ ...DEFAULTS, ...overrides })

describe('the stored thresholds as text', () => {
  it('shows his current rules as he would type them, an off rule as an empty box', () => {
    expect(textsOf(DEFAULT_GUARD_SETTINGS)).toEqual(DEFAULTS)
    expect(textsOf({ ...DEFAULT_GUARD_SETTINGS, max_trades_per_day: 4, allowed_from_minute: 545, allowed_to_minute: 1_260, drawdown_max_bp: 25 })).toMatchObject({
      maxTrades: '4', allowedFrom: '09:05', allowedTo: '21:00', drawdownMax: '0.25',
    })
  })

  it('reads back exactly what it showed', () => {
    const mine = { no_stop_seconds: 45, revenge_minutes: 1_440, max_trades_per_day: 1_000, allowed_from_minute: 1_320, allowed_to_minute: 120, drawdown_max_bp: 10_000 }
    expect(parseGuardSettings(textsOf(mine))).toEqual({ ok: true, settings: mine })
    expect(parseGuardSettings(textsOf(DEFAULT_GUARD_SETTINGS))).toEqual({ ok: true, settings: DEFAULT_GUARD_SETTINGS })
  })
})

describe('what he types', () => {
  it('takes an empty box as "off", never as zero', () => {
    expect(typed({ noStopSeconds: '', revengeMinutes: ' ', drawdownMax: '' })).toEqual({
      ok: true,
      settings: { no_stop_seconds: null, revenge_minutes: null, max_trades_per_day: null, allowed_from_minute: null, allowed_to_minute: null, drawdown_max_bp: null },
    })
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
      const parsed = parseGuardSettings({ noStopSeconds: a, revengeMinutes: b, drawdownMax: a, maxTrades: b, allowedFrom: a, allowedTo: b })
      if (parsed.ok) expect(GuardSettingsSchema.safeParse(parsed.settings).success).toBe(true)
      else expect(Object.keys(parsed.refused).length).toBeGreaterThan(0)
    }
  })
})
