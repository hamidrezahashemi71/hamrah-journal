import { describe, expect, it } from 'vitest'

import { makeCardOfKind } from '../../server/test-support/fixtures.ts'
import { CARD_KINDS } from '../card-kinds/index.ts'
import type { Card } from '../schemas/card.ts'
import { planToWatch } from './watch.ts'

/**
 * **A plan's stored rules, as the engine reads them** (D-860): every time on the broker's clock. FeneFX is at +03:00
 * in October and he is at +03:30, so his 19:30 is the broker's 19:00, and a plan saved at 11:46 broker was written at
 * 08:46Z. Red-proof, run against this file alone: his offset added instead of taken away; the broker's offset left out of
 * the written time — each turned a case below red.
 */
const ACCOUNT = 'acc00000-0000-4000-8000-000000000001'
const BROKER = 180
const TEHRAN = 210
const at = (hour: number, minute: number): number => Date.UTC(2026, 9, 6, hour, minute) / 1000

const plan = (more: Partial<Card> = {}): Card => makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, {
  day: '2026-10-06', created_at: '2026-10-06T08:46:00Z', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 4_153_000, stop_price_scaled: 4_148_000,
  invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 4_151_000, at_1r_action: 'BREAKEVEN', leg2_condition: 'FRESH_M5_SIGNAL', exit_by_minute: 19 * 60 + 30,
  ...more,
})

describe('planToWatch', () => {
  it('reads every rule, on the broker\'s clock: written 11:46, out by his 19:30 = the broker\'s 19:00, 1R = 2 × entry − stop', () => {
    expect(planToWatch(plan(), BROKER, TEHRAN)).toEqual({
      side: 'LONG', invalidation: { rule: 'M5_CLOSE_BEYOND', levelScaled: 4_151_000, since: at(11, 46) }, structural: null, oneRScaled: 4_158_000, leg2: true, exitAt: at(19, 0), writtenAt: at(11, 46),
    })
  })

  it('no 1R without its action, its entry or its stop; no leg 2 for NONE; no exit, no invalidation, when the plan has none', () => {
    expect(planToWatch(plan({ at_1r_action: null }), BROKER, TEHRAN)?.oneRScaled).toBeNull()
    expect(planToWatch(plan({ stop_price_scaled: null }), BROKER, TEHRAN)?.oneRScaled).toBeNull()
    expect(planToWatch(plan({ leg2_condition: 'NONE' }), BROKER, TEHRAN)?.leg2).toBe(false)
    expect(planToWatch(plan({ exit_by_minute: null, invalidation_kind: null, invalidation_level_scaled: null }), BROKER, TEHRAN)).toMatchObject({ exitAt: null, invalidation: null })
  })

  it('nothing to watch on a plan with no symbol or no side', () => {
    expect(planToWatch(plan({ direction: null }), BROKER, TEHRAN)).toBeNull()
    expect(planToWatch(plan({ symbol: null }), BROKER, TEHRAN)).toBeNull()
  })
})
