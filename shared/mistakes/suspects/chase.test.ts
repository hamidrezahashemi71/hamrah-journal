import { describe, expect, it } from 'vitest'

import type { PlanSources } from '../../schemas/plan-sources.ts'
import { chaseOf, type ChaseTrade } from './chase.ts'

/**
 * **CHASE** (SMB7-A, D-927): a fill more than K × ATR from its plan's built level, on the late side only (R5). A LONG
 * built on yesterday's low at 4176.60 with ATR 1.50; K 0.50 puts the line at 0.75 — 4177.35 for a buy.
 *
 * Red-proofs, each run against this file alone: the late-side test dropped (a fill below the level called a chase); the
 * direction check dropped; `entryFarOf`'s `<=` loosened to `<` (the line itself called far) — each turned a case below red.
 */
const SOURCES: PlanSources = {
  symbol: 'XAUUSD', direction: 'LONG', atr_scaled: 150, family: 'BLSH',
  level: { source: 'PREV_DAY_LOW', scaled: 417_660 }, structure_scaled: 417_660,
  stop: { k_hundredths: 100, scaled: 417_510 },
  target: { rule: 'NEXT_LEVEL', source: 'SESSION_HIGH', scaled: 418_900 },
  lots_hundredths: 10,
  grade: { rule: 'B', reason: 'RANGE' },
  proposal: null,
}
const K = 50
const trade = (entry: number | null, more: Partial<ChaseTrade> = {}): ChaseTrade => ({ direction: 'LONG', symbol: 'XAUUSD', entry_price_scaled: entry, ...more })

describe('chaseOf', () => {
  it('a buy filled 2.10 ATR above its level was chased, judged against K as it stands', () => {
    expect(chaseOf(trade(417_975), SOURCES, K)).toEqual({ rule: 'CHASE', atr_multiple_hundredths: 210, k_hundredths: 50 })
  })

  it('exactly K × ATR away is not far; one tick beyond is', () => {
    expect(chaseOf(trade(417_735), SOURCES, K)).toBeNull()
    expect(chaseOf(trade(417_736), SOURCES, K)).toEqual({ rule: 'CHASE', atr_multiple_hundredths: 50, k_hundredths: 50 })
  })

  it('a buy filled far BELOW its level is a better price, never a chase (R5)', () => {
    expect(chaseOf(trade(417_000), SOURCES, K)).toBeNull()
  })

  it('mirrors for a sell: far below its level is late, far above is not', () => {
    const short: PlanSources = { ...SOURCES, direction: 'SHORT', structure_scaled: null, stop: null, target: null }
    expect(chaseOf(trade(417_300, { direction: 'SHORT' }), short, K)).toEqual({ rule: 'CHASE', atr_multiple_hundredths: 240, k_hundredths: 50 })
    expect(chaseOf(trade(418_000, { direction: 'SHORT' }), short, K)).toBeNull()
  })

  it('a larger K moves the line', () => {
    expect(chaseOf(trade(417_975), SOURCES, 250)).toBeNull()
  })

  it('cannot be judged, so says nothing: a plan typed by hand, no level, no ATR, no fill, no side', () => {
    expect(chaseOf(trade(417_975), null, K)).toBeNull()
    expect(chaseOf(trade(417_975), { ...SOURCES, level: null, structure_scaled: null, stop: null, target: null }, K)).toBeNull()
    expect(chaseOf(trade(417_975), { ...SOURCES, atr_scaled: null }, K)).toBeNull()
    expect(chaseOf(trade(null), SOURCES, K)).toBeNull()
    expect(chaseOf(trade(417_975, { direction: null }), SOURCES, K)).toBeNull()
  })

  it('a derivation of another symbol or side than the trade is not the plan he took (D-838)', () => {
    expect(chaseOf(trade(417_975, { symbol: 'EURUSD' }), SOURCES, K)).toBeNull()
    // A sell 2.40 ATR under a long's level would be late for a sell — but it is not this derivation's side.
    expect(chaseOf(trade(417_300, { direction: 'SHORT' }), SOURCES, K)).toBeNull()
  })
})
