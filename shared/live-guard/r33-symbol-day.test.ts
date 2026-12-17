import { describe, expect, it } from 'vitest'

import { evaluate } from './evaluate.ts'
import type { Alert, Fired } from './facts.ts'
import type { GuardInstrument } from './symbol-frame.ts'
import { deal, facts, firedFrom, GOLD, position } from './test-facts.ts'

/**
 * **R33 «سقف ضرر روزانهٔ نماد»** (RISK-FRAME-1, D-1207; the plan's §1.3, §2.4; FARSI §177 rows 21–22). The account is
 * `test-facts.ts`' 10,000.00 at the day's start, its own daily limit 2 % (200.00); the symbols' caps are test numbers (C14):
 * XAUUSD 1 % = 100.00.
 *
 * Red-proofs, each against this file alone: `>` for `≥`; firing on a floating loss; firing twice in a day (no memory of
 * what fired); firing with no cap (the account's daily limit standing in for the symbol's).
 */
const US500: GuardInstrument = { price_scale: 100, value_per_unit_minor: 100, lot_step: 1, min_lot: 1, risk_per_trade_bp: null, day_loss_max_bp: null }
const capped = (gold: number | null, us500: number | null = null) =>
  new Map([['XAUUSD', { ...GOLD, day_loss_max_bp: gold }], ['US500', { ...US500, day_loss_max_bp: us500 }]])

/** A closed XAUUSD trade of `loss_minor`, commission included. */
const lost = (loss_minor: number, position_id = 11, symbol = 'XAUUSD') => [
  deal({ entry: 'IN', position_id, symbol, commission_minor: -100 }),
  deal({ entry: 'OUT', position_id, symbol, profit_minor: -(loss_minor - 200), commission_minor: -100 }),
]

const r33 = (seen: ReturnType<typeof facts>, fired: readonly Fired[] = []): readonly Alert[] =>
  evaluate(seen, fired).alerts.filter((alert) => alert.rule === 'R33')

describe('R33 — a symbol’s realized loss reaches its day cap', () => {
  it('fires at the cap itself, level 2, the symbol its subject, with the figures it was judged by', () => {
    expect(r33(facts({ deals: lost(10_000), instruments: capped(100) }))).toEqual([{
      rule: 'R33', level: 2, subject: 'XAUUSD', step: 0,
      measured: { symbol: 'XAUUSD', loss_minor: 10_000, cap_minor: 10_000, cap_bp: 100, balance_at_day_start_minor: 1_000_000 },
    }])
  })

  it('does not fire a minor unit below it', () => {
    expect(r33(facts({ deals: lost(9_999), instruments: capped(100) }))).toEqual([])
  })

  it('fires once a broker day: what fired is not fired again, however far the loss goes', () => {
    const first = facts({ deals: lost(10_000), instruments: capped(100) })
    const later = facts({ deals: [...lost(10_000), ...lost(5_000, 12)], instruments: capped(100) })
    expect(r33(later, firedFrom(r33(first)))).toEqual([])
  })

  it('never fires on a floating loss — only a closed one is the day’s fact', () => {
    const floating = position({ profit_minor: -50_000 })
    const seen = facts({ deals: lost(1_000), positions: [floating], floating_minor: -50_000, instruments: capped(100) })
    expect(r33(seen)).toEqual([])
  })

  it('is off with no cap — the account’s daily limit never stands in for the symbol’s', () => {
    const seen = facts({ deals: lost(30_000), instruments: capped(null) })
    expect(evaluate(seen, []).alerts.map((alert) => alert.rule)).toContain('R1')
    expect(r33(seen)).toEqual([])
    expect(evaluate(facts({ today: 'unread', instruments: capped(null) }), []).unavailable).not.toContain('R33')
  })

  it('judges each capped symbol by its own cap, on its own loss', () => {
    const seen = facts({ deals: [...lost(10_000), ...lost(15_000, 21, 'US500')], instruments: capped(100, 200) })
    expect(r33(seen).map((alert) => alert.subject)).toEqual(['XAUUSD'])
    const both = facts({ deals: [...lost(10_000), ...lost(20_000, 21, 'US500')], instruments: capped(100, 200) })
    expect(r33(both).map((alert) => alert.subject)).toEqual(['XAUUSD', 'US500'])
  })

  it('says it cannot judge when today’s deals were not read — never silently skipped', () => {
    expect(evaluate(facts({ today: 'unread', instruments: capped(100) }), []).unavailable).toContain('R33')
  })
})
