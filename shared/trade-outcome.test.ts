import { describe, expect, it } from 'vitest'

import { makeResultCard, makeTradeCard } from '../server/test-support/fixtures.ts'
import type { InstrumentSpec } from './risk.ts'
import { initialRiskMinor, tradeOutcome } from './trade-outcome.ts'

const XAUUSD: InstrumentSpec = { price_scale: 100, value_per_unit_minor: 10000, lot_step: 1, min_lot: 1 }

/**
 * The fixture's position: long 0.02 from 4394.12, stop when set 4389.41 — a risk of 9.42 (`shared/risk.ts`'s own
 * verified fill). Every R below is a net over that 942.
 */
const trade = (overrides: Parameters<typeof makeTradeCard>[1] = {}) => makeTradeCard('acc', { id: 'trade', ...overrides })
const result = (id: string, overrides: Parameters<typeof makeResultCard>[1] = {}) =>
  makeResultCard('acc', { id, settles_card_id: 'trade', mt5_broker_time: '2026-10-08T12:17:03', ...overrides })

describe('tradeOutcome — how a trade ended, derived from the cards that settle it', () => {
  it('is open while nothing settles it', () => {
    expect(tradeOutcome(trade(), [], XAUUSD)).toEqual({ state: 'open' })
  })

  it('reads one close: its broker stamp, its net, and the net over the initial risk', () => {
    const outcome = tradeOutcome(trade(), [result('r1', { profit_minor: 1884 })], XAUUSD)
    expect(outcome).toEqual({
      state: 'closed',
      closes: [{ id: 'r1', broker_time: '2026-10-08T12:17:03', occurred_at: expect.any(String) as string, day: '2026-09-09', net_minor: 1884 }],
      net_minor: 1884,
      r_hundredths: 200,
    })
  })

  it('sums partial closes — a profit and a loss, each its own row', () => {
    const outcome = tradeOutcome(
      trade(),
      [result('r1', { profit_minor: 1000 }), result('r2', { loss_minor: 529, mt5_broker_time: '2026-10-08T12:40:10' })],
      XAUUSD,
    )
    if (outcome.state !== 'closed') throw new Error('open')
    expect(outcome.closes.map((close) => [close.broker_time, close.net_minor])).toEqual([
      ['2026-10-08T12:17:03', 1000],
      ['2026-10-08T12:40:10', -529],
    ])
    expect(outcome.net_minor).toBe(471)
    expect(outcome.r_hundredths).toBe(50)
  })

  it("counts the trade's own entry commission and swap in the net — the whole trade", () => {
    const outcome = tradeOutcome(trade({ commission_minor: -7, swap_minor: -3 }), [result('r1', { profit_minor: 952 })], XAUUSD)
    if (outcome.state !== 'closed') throw new Error('open')
    expect(outcome.net_minor).toBe(942)
    expect(outcome.r_hundredths).toBe(100)
  })

  it('drops an entry cost that was not recorded, and counts a recorded zero', () => {
    const unrecorded = tradeOutcome(trade({ commission_minor: null, swap_minor: null }), [result('r1', { loss_minor: 942 })], XAUUSD)
    const zero = tradeOutcome(trade({ commission_minor: -7, swap_minor: 0 }), [result('r1', { loss_minor: 942 })], XAUUSD)
    expect(unrecorded.state === 'closed' && unrecorded.net_minor).toBe(-942)
    expect(zero.state === 'closed' && zero.net_minor).toBe(-949)
  })

  it("does not add a result's own commission and swap again — they are inside its net (D-223)", () => {
    const outcome = tradeOutcome(trade(), [result('r1', { profit_minor: 519, commission_minor: -7, swap_minor: 0 })], XAUUSD)
    expect(outcome.state === 'closed' && outcome.net_minor).toBe(519)
  })

  it('gives a loss a negative R, rounded half away from zero like a profit of the same size', () => {
    const loss = tradeOutcome(trade(), [result('r1', { loss_minor: 499 })], XAUUSD) // 499 / 942 = 0.5297…
    const half = tradeOutcome(trade(), [result('r1', { loss_minor: 471 })], XAUUSD) // exactly 0.50
    const win = tradeOutcome(trade({ volume_lots_hundredths: 4 }), [result('r1', { profit_minor: 10 })], XAUUSD) // 10 / 1884 = 0.0053…
    const edge = tradeOutcome(trade({ volume_lots_hundredths: 4 }), [result('r1', { loss_minor: 9420 })], XAUUSD)
    expect(loss.state === 'closed' && loss.r_hundredths).toBe(-53)
    expect(half.state === 'closed' && half.r_hundredths).toBe(-50)
    expect(win.state === 'closed' && win.r_hundredths).toBe(1)
    expect(edge.state === 'closed' && edge.r_hundredths).toBe(-500)
  })

  it('rounds an exact half away from zero on both sides, and a loss too small to count is 0 and not -0', () => {
    // A stop 1.00 from the entry on 0.02 lot risks exactly 2.00, so a net of 0.01 is 0.005 R — a true half.
    const risks200 = trade({ stop_price_scaled: 439_312 })
    const rOf = (net: Parameters<typeof makeResultCard>[1]) => {
      const outcome = tradeOutcome(risks200, [result('r1', net)], XAUUSD)
      return outcome.state === 'closed' ? outcome.r_hundredths : 'open'
    }
    expect(initialRiskMinor(risks200, XAUUSD)).toBe(200)
    expect(rOf({ profit_minor: 1 })).toBe(1)
    expect(rOf({ loss_minor: 1 })).toBe(-1)
    expect(rOf({ loss_minor: 3 })).toBe(-2)
    const tiny = tradeOutcome(trade({ volume_lots_hundredths: 400 }), [result('r1', { loss_minor: 1 })], XAUUSD)
    expect(Object.is(tiny.state === 'closed' && tiny.r_hundredths, 0)).toBe(true)
  })

  it('has no R without an initial stop — and the stop at close never stands in for it', () => {
    const noStop = trade({ stop_price_scaled: null, close_stop_scaled: 438_941 })
    const outcome = tradeOutcome(noStop, [result('r1', { loss_minor: 942 })], XAUUSD)
    expect(outcome.state === 'closed' && outcome.net_minor).toBe(-942)
    expect(outcome.state === 'closed' && outcome.r_hundredths).toBeNull()
    expect(initialRiskMinor(noStop, XAUUSD)).toBeNull()
  })

  it('measures R against the stop when set, whatever the stop at close became', () => {
    // Moved to break-even before the close: a risk of zero if it were read, 9.42 as set.
    const moved = trade({ close_stop_scaled: 439_412 })
    const outcome = tradeOutcome(moved, [result('r1', { profit_minor: 942 })], XAUUSD)
    expect(outcome.state === 'closed' && outcome.r_hundredths).toBe(100)
  })

  it('has no R when there is nothing to divide by: a stop at the entry, no volume, no instrument', () => {
    const closes = [result('r1', { profit_minor: 100 })]
    const atEntry = tradeOutcome(trade({ stop_price_scaled: 439_412 }), closes, XAUUSD)
    const noVolume = tradeOutcome(trade({ volume_lots_hundredths: null }), closes, XAUUSD)
    const noInstrument = tradeOutcome(trade(), closes, undefined)
    for (const outcome of [atEntry, noVolume, noInstrument]) {
      expect(outcome.state === 'closed' && outcome.net_minor).toBe(100)
      expect(outcome.state === 'closed' && outcome.r_hundredths).toBeNull()
    }
  })

  it('refuses a settling card with no profit column, as the balance does', () => {
    expect(() => tradeOutcome(trade(), [result('r1', { profit_minor: null })], XAUUSD)).toThrow(/profit_minor/)
  })
})
