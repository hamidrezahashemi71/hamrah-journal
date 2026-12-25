import { describe, expect, it } from 'vitest'

import { gradeByRule } from '../../../shared/plan-build/grade.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../../shared/schemas/guard-settings.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { Signal } from '../../../shared/schemas/signal.ts'
import type { WeightInputs } from '../day-context/weightInputs.ts'
import type { BuildInputs } from '../plan-build/index.ts'
import { signalSeed } from './signalSeed.ts'

/**
 * **A #plan's seed from a shadow signal** (UX-11 item 29, D-1052): the signal's side, E1 as the entry, its SL and TP and
 * its symbol, each at the instrument's own scale; the rule's grade from the call in force now; the panel's lots, never the
 * signal's; the link the create writes; and the plan's text as given.
 */
const ACCOUNT = '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803'
const GOLD = { account_id: ACCOUNT, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 } as unknown as Instrument
const SIGNAL: Signal = {
  id: 'b8a5f2a6-0e3c-4c51-9a1f-5d7d3c0e9a11', account_id: ACCOUNT, symbol: 'XAUUSD',
  signal_time: Date.UTC(2026, 10, 20, 12, 1) / 1000, broker_day: '2026-11-20', side: 'SHORT',
  e1_scaled: 358_250, sl_scaled: 359_150, tp_scaled: 356_000, atr_scaled: 150, price_scale: 100, broker_offset_minutes: 120,
  context_in_force: 'RANGE', news_blocked: 0, status: 'SHADOW', detected_at: '2026-11-20T13:32:05+03:30',
}
const RANGE_NOW = {
  state: 'ready', settings: DEFAULT_GUARD_SETTINGS, newsActive: [], drawdownActive: false, newsLater: null,
  calls: [{ id: '00000000-0000-4000-8000-0000000000c1', account_id: ACCOUNT, day: '2026-11-20', symbol: 'XAUUSD', context: 'RANGE', note: null, set_at: '2026-11-20T12:06:00+03:30' }],
} as unknown as WeightInputs
const inputs = (more: Partial<BuildInputs> = {}): BuildInputs => ({
  accountId: ACCOUNT, settings: DEFAULT_GUARD_SETTINGS, weights: RANGE_NOW, guard: null, instruments: [GOLD], ...more,
})

describe('signalSeed', () => {
  it('opens on the signal\'s own side, E1, SL, TP and symbol, with the link and the text', () => {
    expect(signalSeed(SIGNAL, inputs(), 'From the shadow signal of 12:01')).toEqual({
      symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 358_250, stop_price_scaled: 359_150, target_price_scaled: 356_000,
      grade: gradeByRule('RANGE', 'none').rule, body: 'From the shadow signal of 12:01', signal_id: SIGNAL.id,
    })
  })

  it('takes no lots from the signal: none while the guard does not size the account', () => {
    expect(signalSeed(SIGNAL, inputs(), '')).not.toHaveProperty('volume_lots_hundredths')
  })

  it('writes each price at the instrument\'s scale, and leaves one empty that does not fit it', () => {
    const fine = { ...SIGNAL, price_scale: 1000, e1_scaled: 3_582_500, sl_scaled: 3_591_500, tp_scaled: 3_560_000 }
    expect(signalSeed(fine, inputs(), '')).toMatchObject({ entry_price_scaled: 358_250, stop_price_scaled: 359_150, target_price_scaled: 356_000 })
    const finer = { ...fine, e1_scaled: 3_582_505 }
    expect(signalSeed(finer, inputs(), '')).toMatchObject({ entry_price_scaled: null, stop_price_scaled: 359_150 })
  })

  it('leaves every price empty for a symbol the account does not define', () => {
    expect(signalSeed(SIGNAL, inputs({ instruments: [] }), '')).toMatchObject({ entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null })
  })

  it('grades by the call in force now — a call against its side grades it as against', () => {
    const up = { ...RANGE_NOW, calls: [{ id: '00000000-0000-4000-8000-0000000000c2', account_id: ACCOUNT, day: '2026-11-20', symbol: 'XAUUSD', context: 'UP', note: null, set_at: '2026-11-20T16:42:00+03:30' }] } as unknown as WeightInputs
    expect(signalSeed(SIGNAL, inputs({ weights: up }), '').grade).toBe(gradeByRule('AGAINST', 'none').rule)
  })

  /** DAY-SYMBOLS-1 (D-1222): a later call on another symbol neither grades nor hides gold's own. Red-proof: `ruleNow` on every call. */
  it('grades by its own symbol’s call, whatever another symbol was called after it', () => {
    const later = { id: '00000000-0000-4000-8000-0000000000c3', account_id: ACCOUNT, day: '2026-11-20', symbol: 'US500', context: 'UP', note: null, set_at: '2026-11-20T16:42:00+03:30' }
    const both = { ...RANGE_NOW, calls: [...(RANGE_NOW as unknown as { calls: object[] }).calls, later] } as unknown as WeightInputs
    expect(signalSeed(SIGNAL, inputs({ weights: both }), '').grade).toBe(gradeByRule('RANGE', 'none').rule)
  })
})
