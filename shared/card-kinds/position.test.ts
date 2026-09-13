import { describe, expect, it } from 'vitest'

import { hasPosition, POSITION_COLUMN_NAMES, POSITION_FACT_COLUMNS } from './position.ts'

/**
 * **What "has a position" means, once** (11d). The form's D-120 display and `listOpenPlans` both read
 * this; the cases are written by hand against the rule, not generated from the list.
 */
describe('hasPosition', () => {
  it('is false for a card with every position column empty or absent', () => {
    expect(hasPosition({})).toBe(false)
    expect(hasPosition({ symbol: null, direction: null, entry_price_scaled: null, risk_pct_bp: null })).toBe(false)
  })

  it('is true for a direction alone, and for a risk percentage alone — D-101', () => {
    expect(hasPosition({ direction: 'SHORT' })).toBe(true)
    expect(hasPosition({ risk_pct_bp: 200 })).toBe(true)
  })

  it('counts a zero percentage as a value he typed, not as nothing', () => {
    expect(hasPosition({ risk_pct_bp: 0 })).toBe(true)
  })

  it('is true for a symbol, each price and a volume', () => {
    expect(hasPosition({ symbol: 'XAUUSD' })).toBe(true)
    expect(hasPosition({ entry_price_scaled: 439_412 })).toBe(true)
    expect(hasPosition({ stop_price_scaled: 438_941 })).toBe(true)
    expect(hasPosition({ target_price_scaled: 440_354 })).toBe(true)
    expect(hasPosition({ volume_lots_hundredths: 2 })).toBe(true)
  })

  /**
   * The two position columns that are not facts about a position. `balance_at_plan_minor` is written on
   * every plan by the server (D-087), so counting it would put every words-only plan back in the strip.
   */
  it('leaves out exactly risk_input_mode and balance_at_plan_minor', () => {
    const left = POSITION_COLUMN_NAMES.filter((column) => !(POSITION_FACT_COLUMNS as readonly string[]).includes(column))
    expect(left.sort()).toEqual(['balance_at_plan_minor', 'risk_input_mode'])
  })
})
