import { describe, expect, it } from 'vitest'

import { DEALS } from '../server/test-support/deals-snapshot.ts'
import type { Deal } from './schemas/deal.ts'
import type { Instrument } from './schemas/instrument.ts'
import { resultFillFor } from './result-fill.ts'
import { NO_FRAME, NO_READING } from '../server/test-support/instrument-row.ts'

const XAUUSD: Instrument = {
  account_id: 'acct-his', ...NO_READING, ...NO_FRAME,
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10000, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30', confirmed_login: null,
  fill_login: null, fill_ticket: null, fill_open_price_scaled: null, fill_close_price_scaled: null,
  fill_volume_lots_hundredths: null, fill_profit_minor: null,
}

/** His closing deals of 2026-10-06, as the connector answered them (`deals-snapshot.ts`). */
const dealOf = (ticket: string): Deal => {
  const found = DEALS.deals.find((deal) => deal.ticket === ticket)
  if (found === undefined) throw new Error(`no ${ticket} in the fixture`)
  return found
}
const WIN = dealOf('DEAL:342001982') // profit 5.26, commission -0.07
const LOSS = dealOf('DEAL:342133428') // profit -188.25, commission -1.12

describe('resultFillFor — one closing deal, its net', () => {
  it('nets profit, commission and swap of that one deal into the profit column', () => {
    const outcome = resultFillFor(WIN, [XAUUSD], [])
    expect(outcome).toEqual({
      ok: true,
      fill: {
        symbol: 'XAUUSD', profit_minor: 526 - 7, loss_minor: 0, mt5_ticket: 'DEAL:342001982',
        commission_minor: -7, swap_minor: 0, broker_time: '2026-10-06T11:42:25', position_id: 385_735_537,
        // The fixture is a reading from before the connector sent `reason`: the price is kept, the reason is not read.
        exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: null,
        // 0028 (UX-5): the gold 0.01 — the deal's own volume, in hundredths of a lot.
        closed_volume_lots_hundredths: 1,
      },
    })
  })

  it('puts a net loss in the loss column as a magnitude, the costs inside it', () => {
    const outcome = resultFillFor(LOSS, [XAUUSD], [])
    if (!outcome.ok) throw new Error('refused')
    expect(outcome.fill.profit_minor).toBe(0)
    expect(outcome.fill.loss_minor).toBe(18_825 + 112)
  })

  it('counts a swap in the net', () => {
    const outcome = resultFillFor({ ...WIN, swap_minor: -30 }, [XAUUSD], [])
    if (!outcome.ok) throw new Error('refused')
    expect(outcome.fill.profit_minor).toBe(526 - 7 - 30)
  })

  it('gives a flat close two zeros, never a negative zero or a missing column', () => {
    const outcome = resultFillFor({ ...WIN, profit_minor: 7 }, [XAUUSD], [])
    if (!outcome.ok) throw new Error('refused')
    expect([outcome.fill.profit_minor, outcome.fill.loss_minor]).toEqual([0, 0])
  })

  it('refuses a symbol the journal has no row for, by its name', () => {
    expect(resultFillFor({ ...WIN, symbol: 'GER40' }, [XAUUSD], [])).toEqual({ ok: false, refusal: { reason: 'unknown-symbol', symbol: 'GER40' } })
  })

  it('refuses a fee rather than dropping the money', () => {
    expect(resultFillFor({ ...WIN, fee_minor: -3 }, [XAUUSD], [])).toEqual({ ok: false, refusal: { reason: 'fee-charged', fee_minor: -3 } })
  })

  it('says a ticket a live #result holds is taken', () => {
    expect(resultFillFor(WIN, [XAUUSD], ['DEAL:342001982'])).toEqual({ ok: false, refusal: { reason: 'ticket-taken', ticket: 'DEAL:342001982' } })
  })
})

/**
 * **What the deal was filled at, and why it closed** (EXIT-PRICE part 1, 0024). Read off the deal and nothing else.
 *
 * Red-proofs, in one run against this file alone: `exit_price_scale` taken from the instrument's row instead of the
 * deal; `exitReasonOf` answering `OTHER` for an absent reason; 4 and 5 swapped — the scale, the absent-reason and the
 * stop-and-target cases went red, and the field-for-field case above with them.
 */
describe('resultFillFor — the exit price, its scale and the reason', () => {
  const exitOf = (deal: Deal) => {
    const outcome = resultFillFor(deal, [XAUUSD], [])
    if (!outcome.ok) throw new Error('refused')
    const { exit_price_scaled, exit_price_scale, exit_reason } = outcome.fill
    return { exit_price_scaled, exit_price_scale, exit_reason }
  }

  /** 342133428 closed at 4160.98 with reason 4, his stop; 342001982 at 4152.00 with reason 5, his target (Addendum A). */
  it('reads his stop and his target by MetaTrader’s own numbers', () => {
    expect(exitOf({ ...LOSS, reason: 4 })).toEqual({ exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' })
    expect(exitOf({ ...WIN, reason: 5 })).toEqual({ exit_price_scaled: 415_200, exit_price_scale: 100, exit_reason: 'TARGET' })
  })

  it.each([0, 1, 2, 3, 6, 7, 8, 9, 42])('reads reason %i — a hand close, an expert, a stop-out, one not yet invented — as OTHER', (reason) => {
    expect(exitOf({ ...WIN, reason }).exit_reason).toBe('OTHER')
  })

  it('reads a deal with no reason as not read — null, never OTHER', () => {
    expect('reason' in WIN).toBe(false)
    expect(exitOf(WIN).exit_reason).toBeNull()
  })

  /**
   * **Rewritten in INSTR-1.** Until 0027 a closing deal at one decimal against a row that says two was WRITTEN, keeping
   * the deal's scale; it is now refused like its opening deal (the case below). What is left of the old case is that
   * the stored scale is the deal's own figure, on an account that defines the symbol at that scale — synthetic: a
   * three-decimal XAUUSD, the second broker's shape.
   */
  it('keeps the scale the deal came with, on an account that defines the symbol at that scale', () => {
    const threeDecimals: Instrument = { ...XAUUSD, price_scale: 1000 }
    const outcome = resultFillFor({ ...WIN, price_scaled: 4_152_005, price_scale: 1000 }, [threeDecimals], [])
    if (!outcome.ok) throw new Error('refused')
    expect(outcome.fill).toMatchObject({ exit_price_scaled: 4_152_005, exit_price_scale: 1000 })
  })

  /** The new check (INSTR-1): an exit price is never written in a scale its account does not price the symbol in. */
  it('refuses a closing deal at another scale than the account’s definition, naming both scales', () => {
    expect(resultFillFor({ ...WIN, price_scaled: 4_152_005, price_scale: 1000 }, [XAUUSD], [])).toEqual({
      ok: false,
      refusal: { reason: 'scale-mismatch', symbol: 'XAUUSD', terminalScale: 1000, journalScale: 100 },
    })
  })

  it('refuses the scale before the fee and before the ticket, as the #trade fill does', () => {
    const outcome = resultFillFor({ ...WIN, price_scale: 1000, fee_minor: -3 }, [XAUUSD], ['DEAL:342001982'])
    expect(outcome).toMatchObject({ ok: false, refusal: { reason: 'scale-mismatch' } })
  })

  it('never lets the price into the net', () => {
    const cheap = resultFillFor({ ...WIN, price_scaled: 1 }, [XAUUSD], [])
    const dear = resultFillFor({ ...WIN, price_scaled: 999_999_999 }, [XAUUSD], [])
    if (!cheap.ok || !dear.ok) throw new Error('refused')
    expect([cheap.fill.profit_minor, cheap.fill.loss_minor]).toEqual([dear.fill.profit_minor, dear.fill.loss_minor])
    expect([cheap.fill.profit_minor, cheap.fill.loss_minor]).toEqual([519, 0])
  })
})
