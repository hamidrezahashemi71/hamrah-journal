import { describe, expect, it } from 'vitest'

import { liveTrade, oneSideMinor, type LiveTradeInput } from './live-trade.ts'

/**
 * **An open position against the quote** (FIELD-1B, D-579), worked by hand on gold: 100.00 per 1.00 of price per lot.
 *
 *   long 1.00 lot at 4150.00, stop when set 4140.00 (1R = 10.00), 7.00 a side          Bid 4155.00 / Ask 4155.30
 *     P/L          5.00 × 100.00 = 500.00 − 2 × 7.00                   = 486.00 · +0.50R (the Bid)
 *     break-even   4150.00 + 14.00 ÷ 100.00 = 4150.14                  → 4.86 beyond it
 *     locked       stop at 4150.00 → −14.00 (the two commissions) · stop at 4152.00 → 186.00, +0.20R · at 4145.00 → 0
 *
 * Red-proofs, each against this file alone: the Bid taken for a short; one commission instead of two; the break-even
 * rounded toward the entry; a stop on the losing side "locking" its loss; the current stop used for R in place of
 * the stop when set; the commission scaled down to the open volume and rounded down — each turned a case below red.
 */
const GOLD = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const PAID = { commission_minor: -700, volume_lots_hundredths: 100 }

const long = (more: Partial<LiveTradeInput> = {}, position: Partial<LiveTradeInput['position']> = {}) => liveTrade({
  direction: 'LONG', instrument: GOLD, initialStopScaled: 414_000, cardEntryScaled: 415_000, opening: PAID,
  quote: { bid_scaled: 415_500, ask_scaled: 415_530 },
  ...more,
  position: { entry_scaled: 415_000, stop_scaled: 414_000, volume_lots_hundredths: 100, swap_minor: 0, ...position },
})

const short = (more: Partial<LiveTradeInput> = {}, position: Partial<LiveTradeInput['position']> = {}) => liveTrade({
  direction: 'SHORT', instrument: GOLD, initialStopScaled: 416_000, cardEntryScaled: 415_000, opening: PAID,
  quote: { bid_scaled: 414_500, ask_scaled: 414_530 },
  ...more,
  position: { entry_scaled: 415_000, stop_scaled: 416_000, volume_lots_hundredths: 100, swap_minor: 0, ...position },
})

describe('a long, closed on the Bid', () => {
  it('books 486.00 and +0.50R now, 4.86 beyond a 4150.14 break-even', () => {
    expect(long()).toEqual({
      price_scaled: 415_500, pnl_minor: 48_600, pnl_r_hundredths: 50,
      break_even_scaled: 415_014, beyond_break_even_scaled: 486,
      locked: { state: 'known', minor: 0, r_hundredths: 0, losing: true }, cost_known: true,
    })
  })

  it('locks nothing with the stop below the entry — 0, never the loss it would take', () => {
    expect(long({}, { stop_scaled: 414_500 }).locked).toEqual({ state: 'known', minor: 0, r_hundredths: 0, losing: true })
  })

  it('locks −14.00 with the stop at the entry: the two commissions are still paid', () => {
    expect(long({}, { stop_scaled: 415_000 }).locked).toEqual({ state: 'known', minor: -1_400, r_hundredths: 0, losing: false })
  })

  it('locks 186.00 and +0.20R with the stop at 4152.00', () => {
    expect(long({}, { stop_scaled: 415_200 }).locked).toEqual({ state: 'known', minor: 18_600, r_hundredths: 20, losing: false })
  })

  it('says a position with no stop locks nothing it can name', () => {
    expect(long({}, { stop_scaled: null }).locked).toEqual({ state: 'no-stop' })
  })

  it('is negative before the break-even: the Bid at 4150.10 is 0.04 short of it', () => {
    expect(long({ quote: { bid_scaled: 415_010, ask_scaled: 415_040 } })).toMatchObject({ pnl_minor: -400, beyond_break_even_scaled: -4, pnl_r_hundredths: 1 })
  })
})

describe('a short, mirrored — closed on the Ask', () => {
  it('books 456.00 and +0.47R at the Ask 4145.30, 4.56 beyond a 4149.86 break-even', () => {
    expect(short()).toMatchObject({
      price_scaled: 414_530, pnl_minor: 45_600, pnl_r_hundredths: 47, break_even_scaled: 414_986, beyond_break_even_scaled: 456,
    })
  })

  it('locks nothing above the entry, −14.00 at it, and 186.00 / +0.20R at 4148.00', () => {
    expect(short({}, { stop_scaled: 415_500 }).locked).toEqual({ state: 'known', minor: 0, r_hundredths: 0, losing: true })
    expect(short({}, { stop_scaled: 415_000 }).locked).toEqual({ state: 'known', minor: -1_400, r_hundredths: 0, losing: false })
    expect(short({}, { stop_scaled: 414_800 }).locked).toEqual({ state: 'known', minor: 18_600, r_hundredths: 20, losing: false })
    expect(short({}, { stop_scaled: null }).locked).toEqual({ state: 'no-stop' })
  })
})

describe('R is measured on the stop when set, never on the stop now', () => {
  it('keeps +0.50R after the stop moved to the entry', () => {
    expect(long({}, { stop_scaled: 415_000 }).pnl_r_hundredths).toBe(50)
  })

  it('measures R from the card’s entry, his to correct, while the money stays on MetaTrader’s', () => {
    // The card says 4151.00 (1R = 11.00 to 4140.00); MetaTrader filled at 4150.00. The Bid at 4155.00 is +4.00 from
    // the card's entry, +0.36R — and the money is still 5.00 from the fill, less the commissions.
    expect(long({ cardEntryScaled: 415_100 })).toMatchObject({ pnl_r_hundredths: 36, pnl_minor: 48_600 })
  })

  it('has no R without a stop when set — the money is still shown', () => {
    expect(long({ initialStopScaled: null })).toMatchObject({ pnl_r_hundredths: null, pnl_minor: 48_600 })
  })
})

describe('the costs', () => {
  it('counts the swap as read, in the P/L and the break-even: −2.50 moves it to 4150.17', () => {
    expect(long({}, { swap_minor: -250 })).toMatchObject({ pnl_minor: 48_350, break_even_scaled: 415_017 })
  })

  it('a credited swap larger than the commissions brings the break-even inside the entry, rounded toward it', () => {
    expect(long({}, { swap_minor: 2_050 }).break_even_scaled).toBe(414_994) // −6.50 → −6, never −7
    expect(short({}, { swap_minor: 2_050 }).break_even_scaled).toBe(415_006)
  })

  it('figures a card with no opening commission on the distance alone, and says so', () => {
    expect(long({ opening: null })).toMatchObject({ pnl_minor: 50_000, break_even_scaled: 415_000, cost_known: false })
  })

  it('scales the commission to the volume still open after a partial close', () => {
    expect(long({}, { volume_lots_hundredths: 50 })).toMatchObject({ pnl_minor: 25_000 - 700, break_even_scaled: 415_014 })
  })

  it('rounds one side up, as a cost is: 0.07 for 0.03 lot, 0.02 of it still open → 0.05', () => {
    expect(oneSideMinor({ commission_minor: -7, volume_lots_hundredths: 3 }, 2)).toBe(5)
    expect(oneSideMinor(null, 2)).toBeNull()
    expect(oneSideMinor({ commission_minor: 3, volume_lots_hundredths: 1 }, 1)).toBe(0) // a rebate is no cost
  })
})
