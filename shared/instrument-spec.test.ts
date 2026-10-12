import { describe, expect, it } from 'vitest'

import { mayConfirm, specComparisonFor } from './instrument-spec.ts'
import { BrokerSpecSchema, type BrokerSpec } from './schemas/instrument-spec.ts'
import { InstrumentSchema, type Instrument } from './schemas/instrument.ts'
import { ALPARI_READING, FIXTURE_ACCOUNT_ID, NO_READING } from '../server/test-support/instrument-row.ts'

/**
 * **The decision that governs the multiplier on every money-at-risk figure in the journal.**
 *
 * The first case is not invented: it is what his terminal actually returned on **2026-10-06, login
 * 53196379** (Alpari, server Alpari-MT5-Demo, USD). Keep those numbers. A tidied-up fixture would make
 * this suite agree with code that is wrong about his real broker, which is the exact failure this
 * feature exists to prevent. D-259 has the raw fields and the arithmetic.
 */

/** The seeded `instruments` row, verified against a real fill of his (migration 0002's comment). */
const JOURNAL: Instrument = InstrumentSchema.parse({
  account_id: FIXTURE_ACCOUNT_ID,
  ...NO_READING,
  symbol: 'XAUUSD',
  price_scale: 100,
  value_per_unit_minor: 10000,
  lot_step: 1,
  min_lot: 1,
  value_source: 'SEEDED',
  confirmed_login: null,
  fill_login: null,
  fill_ticket: null,
  fill_open_price_scaled: null,
  fill_close_price_scaled: null,
  fill_volume_lots_hundredths: null,
  fill_profit_minor: null,
  created_at: '2026-09-12T00:00:00+03:30',
  updated_at: '2026-09-12T00:00:00+03:30',
})

/** Alpari's XAUUSD exactly as read on 2026-10-06 — the two derivations disagree by 10×. */
function hisBroker(overrides: Partial<BrokerSpec> = {}): BrokerSpec {
  return BrokerSpecSchema.parse({
    symbol: 'XAUUSD',
    price_scale: 100,
    value_per_unit_minor: 1000,
    contract_value_per_unit_minor: 10000,
    lot_step: 1,
    min_lot: 1,
    ...ALPARI_READING,
    currency_profit: 'USD',
    account_currency: 'USD',
    account_login: 53196379,
    tick_value_symmetric: true,
    ...overrides,
  })
}

/** A broker whose two derivations agree with each other and with the journal. */
function agreeing(overrides: Partial<BrokerSpec> = {}): BrokerSpec {
  return hisBroker({ value_per_unit_minor: 10000, ...overrides })
}

describe('his own terminal, as measured on 2026-10-06', () => {
  const comparison = specComparisonFor(hisBroker(), JOURNAL)

  it('refuses, because the broker contradicts itself', () => {
    expect(comparison.verdict).toBe('refused')
    expect(comparison.refusals).toEqual([
      { reason: 'contract-size-disagrees', fromTickValue: 1000, fromContractSize: 10000 },
    ])
  })

  it('still shows every number, so the refusal can be read rather than believed', () => {
    expect(comparison.fields).toEqual([
      { field: 'price_scale', broker: 100, journal: 100, equal: true },
      { field: 'value_per_unit_minor', broker: 1000, journal: 10000, equal: false },
      { field: 'lot_step', broker: 1, journal: 1, equal: true },
      { field: 'min_lot', broker: 1, journal: 1, equal: true },
    ])
  })

  it('permits no write', () => {
    expect(mayConfirm(comparison)).toBe(false)
  })

  /**
   * The guard on the guard. Without the contract-size cross-check this comparison would report only
   * that one field differs — and the day the journal's row was "corrected" to the broker's 1000, every
   * money-at-risk figure already in the journal would silently become a tenth of the truth.
   */
  it('would otherwise look like a mere disagreement, which is the trap', () => {
    const withoutTheCrossCheck = specComparisonFor(
      hisBroker({ contract_value_per_unit_minor: 1000 }),
      JOURNAL,
    )
    expect(withoutTheCrossCheck.verdict).toBe('differs')
    expect(withoutTheCrossCheck.refusals).toEqual([])
    expect(mayConfirm(withoutTheCrossCheck)).toBe(false)
  })
})

describe('the four refusals', () => {
  it('refuses a symbol the journal does not hold, and never guesses one', () => {
    const comparison = specComparisonFor(hisBroker({ symbol: 'XAUUSD.m' }), null)
    expect(comparison.verdict).toBe('refused')
    expect(comparison.refusals).toEqual([{ reason: 'unknown-instrument', symbol: 'XAUUSD.m' }])
    expect(comparison.fields).toEqual([])
  })

  it('refuses a profit currency that is not the account’s', () => {
    const comparison = specComparisonFor(agreeing({ currency_profit: 'EUR' }), JOURNAL)
    expect(comparison.refusals).toContainEqual({
      reason: 'profit-currency', currencyProfit: 'EUR', accountCurrency: 'USD',
    })
  })

  it('refuses a tick value that differs between profit and loss', () => {
    const comparison = specComparisonFor(agreeing({ tick_value_symmetric: false }), JOURNAL)
    expect(comparison.refusals).toContainEqual({ reason: 'asymmetric-tick-value' })
  })

  it('reports every refusal that applies, not only the first', () => {
    const comparison = specComparisonFor(
      hisBroker({ currency_profit: 'EUR', tick_value_symmetric: false }),
      JOURNAL,
    )
    expect(comparison.refusals.map((one) => one.reason)).toEqual([
      'profit-currency', 'asymmetric-tick-value', 'contract-size-disagrees',
    ])
  })

  it('outranks a mere difference — a specification it cannot trust is not "one field off"', () => {
    const comparison = specComparisonFor(
      hisBroker({ value_per_unit_minor: 9999, contract_value_per_unit_minor: 10000 }),
      JOURNAL,
    )
    expect(comparison.verdict).toBe('refused')
  })
})

describe('a broker that agrees', () => {
  it('is confirmable, and changes no number', () => {
    const comparison = specComparisonFor(agreeing(), JOURNAL)
    expect(comparison.verdict).toBe('confirmable')
    expect(comparison.refusals).toEqual([])
    expect(comparison.fields.every((one) => one.equal)).toBe(true)
    expect(mayConfirm(comparison)).toBe(true)
  })

  it.each([
    ['price_scale', { price_scale: 1000 }],
    ['lot_step', { lot_step: 10 }],
    ['min_lot', { min_lot: 10 }],
  ])('is not confirmable when %s disagrees with the journal', (field, overrides) => {
    const comparison = specComparisonFor(agreeing(overrides), JOURNAL)
    expect(comparison.verdict).toBe('differs')
    expect(comparison.fields.find((one) => one.field === field)?.equal).toBe(false)
    expect(mayConfirm(comparison)).toBe(false)
  })

  it('is still confirmable when the row was already read from MetaTrader', () => {
    const already = InstrumentSchema.parse({ ...JOURNAL, value_source: 'MT5', confirmed_login: 53_196_379 })
    expect(specComparisonFor(agreeing(), already).verdict).toBe('confirmable')
  })
})
