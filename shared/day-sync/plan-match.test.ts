import { describe, expect, it } from 'vitest'

import { CardSchema, type Card } from '../schemas/card.ts'
import { planMatchOf, PRICE_TOLERANCE_UNITS, type OrderFacts } from './plan-match.ts'

/**
 * **Which plan a pending order already is** (PLAN-1). Figures written by hand.
 *
 * The same order on two brokers, because one unit is a different distance on each:
 *
 * | account | decimals | scale | sell limit 4150.00, stop 4156.00 | one unit |
 * |---|---|---|---|---|
 * | Alpari | 2 | 100 | 415000, 415600 | 0.01 |
 * | FeneFX | 3 | 1000 | 4150000, 4156000 | 0.001 |
 *
 * Red-proofs, each a mutation of `plan-match.ts` run against this file alone, each red: the tolerance raised to 2;
 * lowered to 0; the entry not compared; the stop not compared; the volume not compared; a plan holding a ticket
 * accepted; the first of two fitting plans returned.
 *
 * **One mutation stayed GREEN, and it is said rather than hidden: the side not compared.** No case can catch it, because
 * none can be built: a stop is on the losing side of its entry on every row (`assertStopOnLosingSide`, and the table's
 * CHECK), so a buy and a sell cannot share an entry AND a stop — comparing the stop already fixes the side. The line
 * stays in the code because it says what is meant; it is not held by a test, and this note is why.
 */
const ACCOUNT = '11112f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b'
let sequence = 0
function plan(more: Partial<Card> = {}): Card {
  sequence += 1
  return CardSchema.parse({
    id: `0f1c2f4e-6b7a-4d3e-8a91-${String(sequence).padStart(12, '0')}`, account_id: ACCOUNT, day: '2026-10-13', kind: 'PLAN',
    occurred_at: '2026-10-13T09:30:00+03:30', timeframe: 'M15', body: '', profit_minor: null, loss_minor: null,
    symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 415_600, target_price_scaled: 413_800, volume_lots_hundredths: 184,
    sort_index: 0, created_at: '2026-10-13T09:30:00+03:30', updated_at: '2026-10-13T09:30:00+03:30', ...more,
  })
}
const ORDER: OrderFacts = { symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 415_600, volume_lots_hundredths: 184 }

describe('planMatchOf', () => {
  it('holds the tolerance at one unit of the last decimal — the constant the cases below are worked from', () => {
    expect(PRICE_TOLERANCE_UNITS).toBe(1)
  })

  it('finds the plan with the order’s own symbol, side, entry, stop and volume', () => {
    const his = plan()
    expect(planMatchOf(ORDER, [plan({ direction: 'LONG', stop_price_scaled: 414_400 }), his])?.id).toBe(his.id)
  })

  it.each([
    ['the entry one unit above', { entry_price_scaled: 415_001 }],
    ['the entry one unit below', { entry_price_scaled: 414_999 }],
    ['the stop one unit above', { stop_price_scaled: 415_601 }],
    ['the stop one unit below', { stop_price_scaled: 415_599 }],
    ['both one unit off, opposite ways', { entry_price_scaled: 415_001, stop_price_scaled: 415_599 }],
  ])('still finds it with %s: the neighbouring tick of another chart', (_label, typed) => {
    const his = plan(typed)
    expect(planMatchOf(ORDER, [his])?.id).toBe(his.id)
  })

  it.each([
    ['the entry two units off', { entry_price_scaled: 415_002 }],
    ['the stop two units off', { stop_price_scaled: 415_598 }],
    ['another volume', { volume_lots_hundredths: 185 }],
    ['the other side', { direction: 'LONG' as const, stop_price_scaled: 414_400 }],
    ['another symbol', { symbol: 'EURUSD' }],
    ['no stop', { stop_price_scaled: null }],
    ['no entry', { entry_price_scaled: null, stop_price_scaled: null, volume_lots_hundredths: null }],
    ['a ticket already — it is another order’s plan', { mt5_ticket: 'ORDER:385836186', plan_source: 'PENDING_ORDER' as const }],
  ])('finds nothing for a plan with %s', (_label, typed) => {
    expect(planMatchOf(ORDER, [plan(typed)])).toBeNull()
  })

  it('does not compare the target: he moves it, and an order with none is still the plan’s order', () => {
    const his = plan({ target_price_scaled: null })
    expect(planMatchOf(ORDER, [his])?.id).toBe(his.id)
    expect(planMatchOf(ORDER, [plan({ target_price_scaled: 400_000 })])).not.toBeNull()
  })

  it('finds nothing when two plans both fit: two intentions, and nothing here chooses between them', () => {
    expect(planMatchOf(ORDER, [plan(), plan({ entry_price_scaled: 415_001 })])).toBeNull()
    // …and a second one that does not fit is not a second candidate.
    const his = plan()
    expect(planMatchOf(ORDER, [his, plan({ entry_price_scaled: 415_002 })])?.id).toBe(his.id)
  })

  it('finds nothing for an order with no side or no volume, and among no plans', () => {
    expect(planMatchOf({ ...ORDER, direction: null }, [plan()])).toBeNull()
    expect(planMatchOf({ ...ORDER, volume_lots_hundredths: null }, [plan()])).toBeNull()
    expect(planMatchOf(ORDER, [])).toBeNull()
  })

  /**
   * The same order at FeneFX's three decimals. One unit is 0.001 there: a plan typed 4150.001 is the order, and one
   * typed 4150.01 — one unit on Alpari, TEN here — is not. The tolerance is in the definition's units, never in price.
   */
  it('judges a three-decimal symbol by its own last decimal: one unit is a tenth of a two-decimal one', () => {
    const order: OrderFacts = { ...ORDER, entry_price_scaled: 4_150_000, stop_price_scaled: 4_156_000 }
    const fenefx = (more: Partial<Card> = {}): Card => plan({ entry_price_scaled: 4_150_000, stop_price_scaled: 4_156_000, target_price_scaled: 4_138_000, ...more })

    expect(planMatchOf(order, [fenefx()])).not.toBeNull()
    expect(planMatchOf(order, [fenefx({ entry_price_scaled: 4_150_001 })])).not.toBeNull() // 4150.001
    expect(planMatchOf(order, [fenefx({ entry_price_scaled: 4_150_010 })])).toBeNull() // 4150.010 — a cent away
    expect(planMatchOf(order, [fenefx({ stop_price_scaled: 4_156_002 })])).toBeNull()
    // And a plan left at the two-decimal integers is ten times away, not a match by accident.
    expect(planMatchOf(order, [plan()])).toBeNull()
  })
})
