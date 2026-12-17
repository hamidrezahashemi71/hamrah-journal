import { describe, expect, it } from 'vitest'

import { riskForVolumeMinor, type InstrumentSpec } from '../risk.ts'
import type { TerminalOrder } from '../schemas/terminal.ts'
import { orderRiskMinor, pendingRisk, positionsMoved, type CommissionOf } from './exposure.ts'
import { GOLD } from './test-facts.ts'
import type { CommissionReference } from './pyramid-sizing.ts'

/**
 * **What MetaTrader holds waiting, priced** (RISK-FRAME-1 session 2, D-1209; the plan's §1.4) — S3's own formula per order:
 * entry to stop at its volume, plus two commission sides at the symbol's reference, through `instrumentOf`.
 *
 * Two fixtures. Gold as the guard's tests have it (100.00 per point per lot, a 1.00 commission per 0.05 lot). And his US500
 * of 2026-12-16 (plan §1.4): 1.00 per point per lot at scale 10, 0.20 per lot per side — P-N7JE2's buy limit, 26.7 lots
 * 3.7 points from its stop, 98.79 + 10.68 = 109.47; P-8ZA6F's, 25.5 lots 3.9 points, 99.45 + 10.20 = 109.65.
 *
 * Red-proofed against this file alone: an order priced by the journal's row without `instrumentOf` (the scale case reads a
 * number where it must read "unknown").
 */
const US500: InstrumentSpec = { price_scale: 10, value_per_unit_minor: 100, lot_step: 1, min_lot: 1 }
const INSTRUMENTS: ReadonlyMap<string, InstrumentSpec> = new Map([['XAUUSD', GOLD], ['US500', US500]])
const REFERENCES: Record<string, CommissionReference> = {
  XAUUSD: { paid_minor: 100, volume_lots_hundredths: 5 },
  US500: { paid_minor: 20, volume_lots_hundredths: 100 },
}
const commissionOf: CommissionOf = (symbol) => REFERENCES[symbol] ?? null

function order(over: Partial<TerminalOrder> = {}): TerminalOrder {
  return {
    ticket: 'ORDER:500000001', pending_type: 'BUY_LIMIT', trigger_scaled: null, symbol: 'XAUUSD', direction: 'LONG',
    volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: 417_000, ...over,
  }
}
const N7JE2 = order({ ticket: 'ORDER:600000001', symbol: 'US500', price_scale: 10, volume_lots_hundredths: 2_670, entry_scaled: 68_200, stop_scaled: 68_163, target_scaled: 68_300 })
const _8ZA6F = order({ ticket: 'ORDER:600000002', symbol: 'US500', price_scale: 10, volume_lots_hundredths: 2_550, entry_scaled: 68_190, stop_scaled: 68_151, target_scaled: 68_300 })

describe('one pending order’s risk', () => {
  it('is entry to stop at its volume, plus two commission sides — S3’s formula: a buy limit, a sell stop', () => {
    expect(orderRiskMinor(order(), INSTRUMENTS, commissionOf)).toBe(5_200)
    expect(orderRiskMinor(order({ pending_type: 'SELL_STOP', direction: 'SHORT', entry_scaled: 414_000, stop_scaled: 415_000, target_scaled: 412_000 }), INSTRUMENTS, commissionOf)).toBe(5_200)
  })

  it('a stop-limit is priced from its limit, never from the price that arms it', () => {
    expect(orderRiskMinor(order({ pending_type: 'BUY_STOP_LIMIT', trigger_scaled: 416_000 }), INSTRUMENTS, commissionOf)).toBe(5_200)
  })

  it('his two US500 buy limits of 2026-12-16: 109.47 and 109.65', () => {
    expect(orderRiskMinor(N7JE2, INSTRUMENTS, commissionOf)).toBe(10_947)
    expect(orderRiskMinor(_8ZA6F, INSTRUMENTS, commissionOf)).toBe(10_965)
  })

  it('a tiny order is rounded as `riskForVolumeMinor` rounds, the commission up as a cost is', () => {
    const tiny = order({ symbol: 'US500', price_scale: 10, volume_lots_hundredths: 1, entry_scaled: 68_200, stop_scaled: 68_199 })
    expect(orderRiskMinor(tiny, INSTRUMENTS, commissionOf)).toBe(riskForVolumeMinor({ instrument: US500, entryScaled: 68_200, stopScaled: 68_199, volumeLotsHundredths: 1 }) + 2)
  })

  it('is unknown, with what to name, when there is no stop, no row, another scale, or no commission yet', () => {
    expect(orderRiskMinor(order({ stop_scaled: null }), INSTRUMENTS, commissionOf)).toEqual({ reason: 'no-stop', ticket: 'ORDER:500000001' })
    expect(orderRiskMinor(order({ symbol: 'US30' }), INSTRUMENTS, commissionOf)).toEqual({ reason: 'unpriced', symbol: 'US30' })
    expect(orderRiskMinor(order({ price_scale: 1_000, entry_scaled: 4_150_000, stop_scaled: 4_140_000 }), INSTRUMENTS, commissionOf))
      .toEqual({ reason: 'scale', ticket: 'ORDER:500000001', symbol: 'XAUUSD' })
    expect(orderRiskMinor(order(), INSTRUMENTS, () => null)).toEqual({ reason: 'exit-cost', symbol: 'XAUUSD' })
  })
})

describe('the orders’ risk, summed', () => {
  it('2026-12-16: both buy limits — 219.12 in two orders', () => {
    expect(pendingRisk([N7JE2, _8ZA6F], INSTRUMENTS, commissionOf, new Set())).toEqual({ state: 'known', minor: 21_912, count: 2 })
  })

  it('leaves this plan’s own tickets out, and only the named symbol’s when one is named', () => {
    expect(pendingRisk([N7JE2, _8ZA6F, order()], INSTRUMENTS, commissionOf, new Set(['ORDER:600000002']))).toEqual({ state: 'known', minor: 16_147, count: 2 })
    expect(pendingRisk([N7JE2, _8ZA6F, order()], INSTRUMENTS, commissionOf, new Set(), 'XAUUSD')).toEqual({ state: 'known', minor: 5_200, count: 1 })
    expect(pendingRisk([], INSTRUMENTS, commissionOf, new Set())).toEqual({ state: 'known', minor: 0, count: 0 })
  })

  it('one order not known makes the whole sum unknown — never a smaller number', () => {
    expect(pendingRisk([N7JE2, order({ stop_scaled: null })], INSTRUMENTS, commissionOf, new Set())).toEqual({ state: 'unknown', unknown: { reason: 'no-stop', ticket: 'ORDER:500000001' } })
    expect(pendingRisk([N7JE2, order({ stop_scaled: null })], INSTRUMENTS, commissionOf, new Set(), 'US500')).toEqual({ state: 'known', minor: 10_947, count: 1 })
    expect(pendingRisk([order({ stop_scaled: null })], INSTRUMENTS, commissionOf, new Set(['ORDER:500000001']))).toEqual({ state: 'known', minor: 0, count: 0 })
  })
})

describe('a position opened since the guard’s read', () => {
  it('is one the snapshot names and the guard does not; one closed since is not', () => {
    const guard = [{ ticket: 'POSITION:1' }, { ticket: 'POSITION:2' }]
    expect(positionsMoved([{ ticket: 'POSITION:1' }, { ticket: 'POSITION:3' }], guard)).toBe(true)
    expect(positionsMoved([{ ticket: 'POSITION:1' }], guard)).toBe(false)
    expect(positionsMoved([], [])).toBe(false)
  })
})
