import { describe, expect, it } from 'vitest'

import type { Card } from './schemas/card.ts'
import { planOutcomeOf } from './plan-outcome.ts'

/**
 * **What became of a plan's trade** (UX-11 item 17, D-1065): none on the day · open (nothing settles it, or a part is
 * still open) · closed whole, with its net and the latest day a close was filed on. Red-proof, this file alone: the
 * `isOpenTrade` clause dropped (the part-closed case red); the latest day taken as the trade's own (the second-day case red).
 */
const TRADE = {
  id: 't', kind: 'TRADE', day: '2026-11-20', profit_minor: null, loss_minor: null, commission_minor: -700, swap_minor: 0, amount_minor: null,
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, volume_lots_hundredths: 100, mt5_ticket: null, mt5_position_ticket: 'POSITION:1',
} as const satisfies Partial<Card>

const close = (id: string, day: string, profit: number, loss: number, closed: number | null) => ({
  id, kind: 'RESULT' as const, day, profit_minor: profit, loss_minor: loss, commission_minor: null, swap_minor: null, amount_minor: null,
  mt5_broker_time: null, occurred_at: `${day}T16:00:00+03:30`, closed_volume_lots_hundredths: closed,
})

describe('what became of a plan’s trade', () => {
  it('none when the day holds no trade from it; open while nothing settles it', () => {
    expect(planOutcomeOf(null, [])).toEqual({ state: 'none' })
    expect(planOutcomeOf(TRADE, [])).toEqual({ state: 'open' })
  })

  it('open while a ticketed trade is closed only in part', () => {
    expect(planOutcomeOf(TRADE, [close('r1', '2026-11-20', 6_000, 0, 50)])).toEqual({ state: 'open' })
  })

  it('closed whole: the net with its own commission, and the latest day a close was filed on', () => {
    expect(planOutcomeOf(TRADE, [close('r1', '2026-11-20', 13_250, 0, 100)])).toEqual({ state: 'closed', net_minor: 12_550, last_day: '2026-11-20' })
    expect(planOutcomeOf(TRADE, [close('r1', '2026-11-20', 6_000, 0, 50), close('r2', '2026-11-21', 0, 9_000, 50)]))
      .toEqual({ state: 'closed', net_minor: -3_700, last_day: '2026-11-21' })
  })

  it('a breakeven is closed at exactly zero — the ground decides what that wears', () => {
    expect(planOutcomeOf(TRADE, [close('r1', '2026-11-20', 700, 0, 100)])).toEqual({ state: 'closed', net_minor: 0, last_day: '2026-11-20' })
  })
})
