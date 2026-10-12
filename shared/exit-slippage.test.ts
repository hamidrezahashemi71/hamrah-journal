import { describe, expect, it } from 'vitest'

import { exitSlippage, targetTouchedUnfilled, type ExitOfResult, type LevelsOfTrade, type TargetOfTrade } from './exit-slippage.ts'

/**
 * **Slippage, case by case** (EXIT-PRICE part 1, D-462). Every expected figure is written by hand, never computed
 * the way the function computes it.
 *
 * Red-proofs, in one run against this file alone: the short side's subtraction turned round; the target read from the
 * stop's column; the scale check removed; an `OTHER` exit measured against the stop — twelve of the twenty cases went
 * red, each mutation's own among them (the short's sign, the target's level, the other scale, the hand close).
 */

/**
 * His 10-06 exit 342133428 as Addendum A measured it: closed 4160.98 by the stop, DEAL_SL 4160.73. The two trades
 * below are cases built around those two numbers — a side each, with a target on its own winning side — not his trade.
 */
const STOPPED: ExitOfResult = { exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' }
const SHORT: LevelsOfTrade = { direction: 'SHORT', close_stop_scaled: 416_073, close_target_scaled: 415_200 }
const LONG: LevelsOfTrade = { direction: 'LONG', close_stop_scaled: 416_073, close_target_scaled: 417_200 }

describe('the stop', () => {
  it('his short, stopped 0.25 above its stop: −0.25, worse for him', () => {
    expect(exitSlippage(STOPPED, SHORT, 100)).toEqual({ against: 'STOP', scaled: -25 })
  })

  it('a long stopped 0.25 below its stop: −0.25', () => {
    expect(exitSlippage({ ...STOPPED, exit_price_scaled: 416_048 }, LONG, 100)).toEqual({ against: 'STOP', scaled: -25 })
  })

  it('a long stopped above its stop, and a short below its own: positive, better than asked', () => {
    expect(exitSlippage({ ...STOPPED, exit_price_scaled: 416_080 }, LONG, 100)).toEqual({ against: 'STOP', scaled: 7 })
    expect(exitSlippage({ ...STOPPED, exit_price_scaled: 416_070 }, SHORT, 100)).toEqual({ against: 'STOP', scaled: 3 })
  })

  it('a fill exactly at the stop is zero — a figure, not an absence, and never −0', () => {
    for (const trade of [LONG, SHORT]) {
      const slippage = exitSlippage({ ...STOPPED, exit_price_scaled: 416_073 }, trade, 100)
      expect(slippage).toEqual({ against: 'STOP', scaled: 0 })
      expect(Object.is(slippage?.scaled, 0)).toBe(true)
    }
  })
})

describe('the target', () => {
  const TAKEN: ExitOfResult = { exit_price_scaled: 417_210, exit_price_scale: 100, exit_reason: 'TARGET' }

  it('a long filled 0.10 above its target: +0.10, better for him', () => {
    expect(exitSlippage(TAKEN, LONG, 100)).toEqual({ against: 'TARGET', scaled: 10 })
  })

  it('a long filled below its target: negative', () => {
    expect(exitSlippage({ ...TAKEN, exit_price_scaled: 417_195 }, LONG, 100)).toEqual({ against: 'TARGET', scaled: -5 })
  })

  it('a short filled below its target is better, above it worse', () => {
    expect(exitSlippage({ ...TAKEN, exit_price_scaled: 415_188 }, SHORT, 100)).toEqual({ against: 'TARGET', scaled: 12 })
    expect(exitSlippage({ ...TAKEN, exit_price_scaled: 415_204 }, SHORT, 100)).toEqual({ against: 'TARGET', scaled: -4 })
  })

  it('is measured against the target, never the stop beside it', () => {
    // 4172.10 against a stop of 4160.73 would be +11.37 on a long; against the target it is +0.10.
    expect(exitSlippage(TAKEN, LONG, 100)?.scaled).toBe(10)
  })
})

describe('when there is nothing to say, it says nothing', () => {
  it.each([
    ['a hand close, an expert, a stop-out', { ...STOPPED, exit_reason: 'OTHER' as const }, SHORT, 100],
    ['a reason that was not read', { ...STOPPED, exit_reason: null }, SHORT, 100],
    ['a result with no exit price', { exit_price_scaled: null, exit_price_scale: null, exit_reason: 'STOP' as const }, SHORT, 100],
    ['a result that settles no trade', STOPPED, undefined, undefined],
    ['a trade with no direction', STOPPED, { ...SHORT, direction: null }, 100],
    ['no stop at close — no recorder line for the trade', STOPPED, { ...SHORT, close_stop_scaled: null }, 100],
    ['a symbol the journal has no row for', STOPPED, SHORT, undefined],
    ['a trade whose instrument is at another scale', STOPPED, SHORT, 1000],
  ])('%s', (_case, result, trade, scale) => {
    expect(exitSlippage(result, trade, scale)).toBeNull()
  })

  it('a target exit with no target at close, though the stop is there', () => {
    expect(exitSlippage({ ...STOPPED, exit_reason: 'TARGET' }, { ...SHORT, close_target_scaled: null }, 100)).toBeNull()
  })

  /** Near is not the same as was: 4160.98 against a stop of 4160.73 is a hand close unless MetaTrader says otherwise. */
  it('never calls a close near the stop a stop', () => {
    expect(exitSlippage({ ...STOPPED, exit_price_scaled: 416_073, exit_reason: 'OTHER' }, SHORT, 100)).toBeNull()
  })
})

describe('other instruments, at their own scale', () => {
  it('EURUSD at five decimals: a short stopped 1.2 pips past its stop', () => {
    const result: ExitOfResult = { exit_price_scaled: 116_764, exit_price_scale: 100_000, exit_reason: 'STOP' }
    expect(exitSlippage(result, { direction: 'SHORT', close_stop_scaled: 116_752, close_target_scaled: null }, 100_000)).toEqual({ against: 'STOP', scaled: -12 })
  })

  it('US30 at one decimal: a long taken 0.3 above its target', () => {
    const result: ExitOfResult = { exit_price_scaled: 467_218, exit_price_scale: 10, exit_reason: 'TARGET' }
    expect(exitSlippage(result, { direction: 'LONG', close_stop_scaled: null, close_target_scaled: 467_215 }, 10)).toEqual({ against: 'TARGET', scaled: 3 })
  })
})

/**
 * **"Target touched on Bid but not filled (spread)"** (UX-5, D-500). Built around his FeneFX position 12497401: a sell
 * with a take-profit of 4182.000 whose most favourable level reached it, closed by hand in two halves.
 *
 * Red-proofs, each run against this file alone: the side check removed (the buy went red); `<=` made `<` (the exact
 * touch); the moved-target check removed; a null reason read as "not the target"; the `TARGET` exclusion removed; the
 * comparison turned round (`>=`) — six, each turning its own case red.
 */
describe('a target touched and not filled', () => {
  const SELL: TargetOfTrade = { direction: 'SHORT', target_price_scaled: 4_182_000, close_target_scaled: 4_182_000, mfe_price_scaled: 4_182_000 }
  const BY_HAND = [{ exit_reason: 'OTHER' as const }, { exit_reason: 'OTHER' as const }]

  it('is said of his sell: the lowest Bid was exactly the target, and no close was the target', () => {
    expect(targetTouchedUnfilled(SELL, BY_HAND)).toBe(true)
  })

  it('is said when Bid went through the target, and when the stop closed it afterwards', () => {
    expect(targetTouchedUnfilled({ ...SELL, mfe_price_scaled: 4_181_640 }, [{ exit_reason: 'STOP' }])).toBe(true)
  })

  it('is said on the target at close alone when the target when set was never recorded', () => {
    expect(targetTouchedUnfilled({ ...SELL, target_price_scaled: null }, BY_HAND)).toBe(true)
  })

  it('is not said one point short of the target', () => {
    expect(targetTouchedUnfilled({ ...SELL, mfe_price_scaled: 4_182_001 }, BY_HAND)).toBe(false)
  })

  it('is never said of a buy — its target fills on Bid, the price the bar holds', () => {
    const buy: TargetOfTrade = { direction: 'LONG', target_price_scaled: 4_182_000, close_target_scaled: 4_182_000, mfe_price_scaled: 4_182_400 }
    expect(targetTouchedUnfilled(buy, BY_HAND)).toBe(false)
    expect(targetTouchedUnfilled({ ...buy, mfe_price_scaled: 4_181_000 }, BY_HAND)).toBe(false)
  })

  it('is not said when the target was moved: the level at close was not the one price reached', () => {
    expect(targetTouchedUnfilled({ ...SELL, target_price_scaled: 4_180_000 }, BY_HAND)).toBe(false)
  })

  it('is not said when a close WAS the target, even a partial one', () => {
    expect(targetTouchedUnfilled(SELL, [{ exit_reason: 'TARGET' }, { exit_reason: 'OTHER' }])).toBe(false)
  })

  it('is not said while any close’s reason was not read — not read is never "not the target"', () => {
    expect(targetTouchedUnfilled(SELL, [{ exit_reason: 'OTHER' }, { exit_reason: null }])).toBe(false)
  })

  it.each([
    ['no excursion was read', { ...SELL, mfe_price_scaled: null }, BY_HAND],
    ['the recorder saw no target at close', { ...SELL, close_target_scaled: null }, BY_HAND],
    ['nothing settles the trade yet', SELL, []],
    ['the trade has no side', { ...SELL, direction: null }, BY_HAND],
  ])('is not said when %s', (_label, trade, closes) => {
    expect(targetTouchedUnfilled(trade, closes)).toBe(false)
  })
})
