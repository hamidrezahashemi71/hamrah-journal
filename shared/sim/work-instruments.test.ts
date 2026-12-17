import { describe, expect, it } from 'vitest'

import type { InstrumentFill } from '../schemas/instrument-fill.ts'
import type { BrokerSpec } from '../schemas/instrument-spec.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { fromWorkJournal, workCopyFor } from './work-instruments.ts'

/**
 * **What the simulator's journal takes of his journal's gold** (UX-7 item 9, D-841, D-842). His row: Alpari XAUUSD,
 * proved by 385735537 on 53196379 (0.01 lot 4146.74 → 4152.00, paid 5.26 — the contract size's figure). The replay
 * reads gold as `sim.json`'s default does: two digits, a 100-oz contract, 10.00 per price unit per lot.
 *
 * Red-proofs, against this file alone: the newest-first sort removed — the "newest" case red; the contract-size filter
 * removed (an older carry-over read with no contract then reaches `reuseFor`) — the carry-over case red.
 */
const REPLAY: BrokerSpec = {
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000,
  currency_profit: 'USD', account_currency: 'USD', account_login: 10_000_001, server: 'SIM-Server', tick_value_symmetric: true,
}
const PAID_526: InstrumentFill = { login: 53_196_379, ticket: 'POSITION:385735537', open_price_scaled: 414_674, close_price_scaled: 415_200, volume_lots_hundredths: 1, profit_minor: 526 }
const FIGURES = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

const his = (over: Partial<Instrument> = {}): Instrument => ({
  account_id: '0a0a0a0a-0000-4000-8000-00000000000a', symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1,
  value_source: 'MANUAL', confirmed_login: null,
  fill_login: PAID_526.login, fill_ticket: PAID_526.ticket, fill_open_price_scaled: PAID_526.open_price_scaled, fill_close_price_scaled: PAID_526.close_price_scaled,
  fill_volume_lots_hundredths: 1, fill_profit_minor: 526,
  spec_server: 'Alpari-MT5-Demo', spec_login: 53_196_379, spec_contract_value_per_unit_minor: 10_000, spec_tick_value_per_unit_minor: 1_000, max_lot: 10_000,
  spec_read_at: '2026-10-29T12:00:00+03:30', risk_per_trade_bp: null, day_loss_max_bp: null,
  created_at: '2026-10-29T12:00:00+03:30', updated_at: '2026-10-29T12:00:00+03:30', ...over,
})
const SEEDED = {
  value_source: 'SEEDED', fill_login: null, fill_ticket: null, fill_open_price_scaled: null, fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null,
} as const satisfies Partial<Instrument>

describe('his journal’s definition, judged by the simulator’s reading', () => {
  it('is taken with his fill as its evidence, on another broker server than the replay’s placeholder', () => {
    expect(workCopyFor(REPLAY, [his()])).toEqual({ ok: true, figures: FIGURES, fill: PAID_526 })
  })

  it('is refused on the digits, and on the contract size — the only two things that must agree (owner, 2026-10-31)', () => {
    expect(workCopyFor(REPLAY, [his({ price_scale: 1_000 })])).toEqual({ ok: false, reason: 'digits', from_login: 53_196_379 })
    expect(workCopyFor(REPLAY, [his({ spec_contract_value_per_unit_minor: 100_000 })])).toEqual({ ok: false, reason: 'contract', from_login: 53_196_379 })
  })

  it('takes the newest of the rows at the replay’s digits and contract, and leaves the others out', () => {
    const fiveDigits = his({ price_scale: 1_000, updated_at: '2026-10-31T09:00:00+03:30' })
    const older = his({ fill_ticket: 'POSITION:1', fill_profit_minor: 999, updated_at: '2026-10-01T09:00:00+03:30' })
    expect(workCopyFor(REPLAY, [older, fiveDigits, his()])).toEqual({ ok: true, figures: FIGURES, fill: PAID_526 })
  })

  it('takes nothing a fill did not prove, nothing read without a contract size, and nothing of another symbol', () => {
    expect(workCopyFor(REPLAY, [])).toEqual({ ok: false, reason: 'none' })
    expect(workCopyFor(REPLAY, [his(SEEDED)])).toEqual({ ok: false, reason: 'none' })
    expect(workCopyFor(REPLAY, [his({ spec_contract_value_per_unit_minor: null, spec_server: null, spec_login: null, spec_tick_value_per_unit_minor: null, max_lot: null, spec_read_at: null })])).toEqual({ ok: false, reason: 'none' })
    expect(workCopyFor(REPLAY, [his({ symbol: 'US30' })])).toEqual({ ok: false, reason: 'none' })
  })

  it('is refused when his trade does not price the replay’s own figure — naming the login of the row judged', () => {
    const newerElsewhere = his({ price_scale: 1_000, fill_login: 53_238_766, updated_at: '2026-10-31T09:00:00+03:30' })
    expect(workCopyFor({ ...REPLAY, value_per_unit_minor: 1_000, contract_value_per_unit_minor: 10_000 }, [newerElsewhere, his({ fill_profit_minor: 900 })]))
      .toEqual({ ok: false, reason: 'not-proved', from_login: 53_196_379 })
  })
})

describe('«از ژورنال کار» (D-842)', () => {
  const practice = new Set([10_000_001])
  it('is a MANUAL row of the simulator’s journal proved on a login none of its accounts holds', () => {
    expect(fromWorkJournal('SIM', his(), practice)).toBe(true)
  })
  it('is never a row proved on a practice login, never a row nothing proved, and never his own journal’s', () => {
    expect(fromWorkJournal('SIM', his({ fill_login: 10_000_001 }), practice)).toBe(false)
    expect(fromWorkJournal('SIM', his(SEEDED), practice)).toBe(false)
    expect(fromWorkJournal('WORK', his(), new Set())).toBe(false)
  })
})
