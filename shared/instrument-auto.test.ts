import { describe, expect, it } from 'vitest'

import { firstFillFor, reuseFor, rowFillFor } from './instrument-auto.ts'
import type { InstrumentFill } from './schemas/instrument-fill.ts'
import type { BrokerSpec } from './schemas/instrument-spec.ts'
import type { Instrument } from './schemas/instrument.ts'

/**
 * **The journal confirming a symbol by itself** (TERM-1 items 1–2, D-831, D-832), on his own evidence.
 *
 * Alpari-MT5-Demo's XAUUSD: two decimals; `symbol_info`'s tick pair says 10.00 per price unit per lot, its contract
 * size 100.00 (D-259). Real money settled it: 385735537 on 53196379, 0.01 lot 4146.74 → 4152.00, paid 5.26 —
 *   526 × 1 × 10000 / (100 × 100) = 526 by the contract size; 526 × 1 × 1000 / 10000 = 52.6 → 53 by the tick pair.
 * And 395290600 on 53238766, 0.01 lot 3976.45 → 3977.70, paid 1.25 — 125 by the contract, 12.5 → 13 by the tick.
 *
 * Red-proofs, each against this file alone: `reuseFor` without the digits test; without the contract test; taking the
 * first of two disagreeing sources; `firstFillFor` writing on an agreeing reading without a fill that predicts it —
 * each turned a case red.
 */
const SPEC: BrokerSpec = {
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 1_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
  currency_profit: 'USD', account_currency: 'USD', account_login: 53_238_766, server: 'Alpari-MT5-Demo', tick_value_symmetric: true,
}
const PAID_526: InstrumentFill = { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 }
const PAID_125: InstrumentFill = { login: 53_238_766, ticket: 'POSITION:395290600', open_price_scaled: 397_645, close_price_scaled: 397_770, volume_lots_hundredths: 1, profit_minor: 125 }

const row = (over: Partial<Instrument> = {}): Instrument => ({
  account_id: '0a0a0a0a-0000-4000-8000-00000000000a', symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1,
  value_source: 'MANUAL', confirmed_login: null,
  fill_login: PAID_526.login, fill_ticket: PAID_526.ticket, fill_open_price_scaled: PAID_526.open_price_scaled, fill_close_price_scaled: PAID_526.close_price_scaled,
  fill_volume_lots_hundredths: 1, fill_profit_minor: 526,
  spec_server: 'Alpari-MT5-Demo', spec_login: 53_196_379, spec_contract_value_per_unit_minor: 10_000, spec_tick_value_per_unit_minor: 1_000, max_lot: 10_000,
  spec_read_at: '2026-10-29T12:00:00+03:30', risk_per_trade_bp: null, day_loss_max_bp: null,
  created_at: '2026-10-29T12:00:00+03:30', updated_at: '2026-10-29T12:00:00+03:30', ...over,
})
const FIGURES = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

describe('another login’s confirmation on the same server (item 1)', () => {
  it('confirms 53238766’s XAUUSD with 53196379’s fill — no trade, no press', () => {
    expect(reuseFor(SPEC, [row()])).toEqual({ ok: true, figures: FIGURES, fill: PAID_526 })
  })

  it('is refused when the digits differ', () => {
    expect(reuseFor({ ...SPEC, price_scale: 1_000 }, [row()])).toEqual({ ok: false, reason: 'digits' })
  })

  it('is refused when the contract size differs', () => {
    expect(reuseFor({ ...SPEC, contract_value_per_unit_minor: 100_000 }, [row()])).toEqual({ ok: false, reason: 'contract' })
  })

  it('is refused when two sources on the server say different things', () => {
    expect(reuseFor(SPEC, [row(), row({ value_per_unit_minor: 1_000 })])).toEqual({ ok: false, reason: 'sources-disagree' })
  })

  it('is refused when the source’s fill does not prove the figure against this login’s reading', () => {
    expect(reuseFor(SPEC, [row({ fill_profit_minor: 300 })])).toEqual({ ok: false, reason: 'not-proved' })
  })
})

describe('the first proving fill of this login (item 2)', () => {
  it('confirms the contract-size figure when the deal fits it and not the tick pair’s', () => {
    expect(firstFillFor(SPEC, [PAID_125])).toEqual({ act: 'confirm', figures: FIGURES, fill: PAID_125 })
  })

  it('confirms the tick pair’s figure when that is the one the deal fits', () => {
    expect(firstFillFor({ ...SPEC, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 1_000 }, [PAID_125]))
      .toEqual({ act: 'confirm', figures: FIGURES, fill: PAID_125 })
  })

  it('asks the one question, with both predictions and the payout, when the deal fits neither', () => {
    expect(firstFillFor(SPEC, [{ ...PAID_125, profit_minor: 300 }])).toEqual({
      act: 'ask', unproved: { ticket: 'POSITION:395290600', predicted_minor: [13, 125], paid_minor: 300 },
    })
  })

  it('waits on a deal that paid under 1.00 — it cannot tell the two apart', () => {
    expect(firstFillFor(SPEC, [{ ...PAID_125, close_price_scaled: 397_735, profit_minor: 90 }])).toEqual({ act: 'wait' })
  })

  it('on an agreeing reading, still writes only on a deal that predicts the figure', () => {
    const agreeing = { ...SPEC, value_per_unit_minor: 10_000 }
    expect(firstFillFor(agreeing, [PAID_125])).toEqual({ act: 'confirm', figures: FIGURES, fill: PAID_125 })
    expect(firstFillFor(agreeing, [{ ...PAID_125, profit_minor: 300 }])).toEqual({
      act: 'ask', unproved: { ticket: 'POSITION:395290600', predicted_minor: [125], paid_minor: 300 },
    })
  })
})

describe('a row already held, not yet proved by a fill', () => {
  const held = row({ value_source: 'MT5', confirmed_login: 53_238_766, fill_login: null, fill_ticket: null, fill_open_price_scaled: null, fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null })

  it('is confirmed by the first proving fill it predicts, its figures unmoved', () => {
    expect(rowFillFor(held, [PAID_125])).toEqual({ act: 'confirm', figures: FIGURES, fill: PAID_125 })
  })

  it('asks when the fill disagrees with it', () => {
    expect(rowFillFor(held, [{ ...PAID_125, profit_minor: 300 }])).toEqual({ act: 'ask', unproved: { ticket: 'POSITION:395290600', predicted_minor: [125], paid_minor: 300 } })
  })

  it('is left alone once a fill proves it (D-272)', () => {
    expect(rowFillFor(row(), [PAID_125])).toEqual({ act: 'wait' })
  })
})

/**
 * **The evidence is judged whole** (`data-integrity-reviewer`, TERM-1 S1 and M2) — tick 10.00, contract 100.00 per unit:
 * 395290600 paid 1.25 over 1.25 (the contract's figure); a second deal paid 1.00 over 10.00 (the tick pair's, 1000 × 1 ×
 * 1000 / 10000 = 100). One deal each way proves nothing — and stays proving nothing however the question is answered.
 */
describe('one deal each way', () => {
  const FITS_TICK: InstrumentFill = { login: 53_238_766, ticket: 'POSITION:395300100', open_price_scaled: 397_000, close_price_scaled: 398_000, volume_lots_hundredths: 1, profit_minor: 100 }

  it('writes nothing, and asks about the first', () => {
    expect(firstFillFor(SPEC, [PAID_125, FITS_TICK])).toEqual({ act: 'ask', unproved: { ticket: 'POSITION:395290600', predicted_minor: [13, 125], paid_minor: 125 } })
  })

  it('«بله» on the question asks about the next — it never lets the other deal decide by elimination (D-483)', () => {
    expect(firstFillFor(SPEC, [PAID_125, FITS_TICK], new Set(['POSITION:395290600'])))
      .toEqual({ act: 'ask', unproved: { ticket: 'POSITION:395300100', predicted_minor: [100, 1_000], paid_minor: 100 } })
    expect(firstFillFor(SPEC, [PAID_125, FITS_TICK], new Set(['POSITION:395290600', 'POSITION:395300100']))).toEqual({ act: 'wait' })
  })

  it('on a reading that agrees with itself, a trade that pays otherwise is asked about, never confirmed past', () => {
    const agreeing = { ...SPEC, value_per_unit_minor: 10_000 }
    expect(firstFillFor(agreeing, [PAID_125, FITS_TICK])).toEqual({ act: 'ask', unproved: { ticket: 'POSITION:395300100', predicted_minor: [1_000], paid_minor: 100 } })
    expect(firstFillFor(agreeing, [PAID_125, FITS_TICK], new Set(['POSITION:395300100']))).toEqual({ act: 'wait' })
  })

  it('another login’s proof is not taken over a trade of this login that fits the other figure', () => {
    expect(reuseFor(SPEC, [row()], [FITS_TICK])).toEqual({ ok: false, reason: 'not-proved' })
  })

  it('a row held is not confirmed past a trade that pays otherwise, and «بله» does not overrule it', () => {
    const held = row({ value_source: 'SEEDED', fill_login: null, fill_ticket: null, fill_open_price_scaled: null, fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null })
    expect(rowFillFor(held, [PAID_125, FITS_TICK])).toEqual({ act: 'ask', unproved: { ticket: 'POSITION:395300100', predicted_minor: [1_000], paid_minor: 100 } })
    expect(rowFillFor(held, [PAID_125, FITS_TICK], new Set(['POSITION:395300100']))).toEqual({ act: 'wait' })
  })
})
