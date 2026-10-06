import { describe, expect, it } from 'vitest'

import { InstrumentSchema } from './instrument.ts'
import type { InstrumentSpec } from '../risk.ts'

const XAUUSD = {
  symbol: 'XAUUSD',
  price_scale: 100,
  value_per_unit_minor: 10_000,
  lot_step: 1,
  min_lot: 1,
  value_source: 'SEEDED',
  confirmed_login: null,
  created_at: '2026-09-12T00:00:00+03:30',
  updated_at: '2026-09-12T00:00:00+03:30',
}

describe('the instrument row', () => {
  it('accepts the seeded XAUUSD row', () => {
    expect(InstrumentSchema.parse(XAUUSD)).toEqual(XAUUSD)
  })

  /**
   * The login is nullable because most rows have never been confirmed by any terminal, and it is an
   * account number rather than a free integer — zero is not an account (migration 0010 says the same
   * in SQL, and the two are deliberately not the same check written once).
   */
  it('accepts a row a terminal confirmed, and refuses a login that is not an account', () => {
    expect(InstrumentSchema.safeParse({ ...XAUUSD, value_source: 'MT5', confirmed_login: 53_196_379 }).success).toBe(true)
    expect(InstrumentSchema.safeParse({ ...XAUUSD, confirmed_login: 0 }).success).toBe(false)
    expect(InstrumentSchema.safeParse({ ...XAUUSD, confirmed_login: 53_196_379.5 }).success).toBe(false)
  })

  it('accepts a five-decimal pair', () => {
    const eurusd = { ...XAUUSD, symbol: 'EURUSD', price_scale: 100_000, value_per_unit_minor: 10_000_000 }
    expect(InstrumentSchema.safeParse(eurusd).success).toBe(true)
  })

  /**
   * The scale is what a price is multiplied by, and `decimalsFor` — the function the parser and
   * the formatter both go through — has no answer for a number that is not a power of ten. Caught
   * here, at the edge, rather than thrown later from inside a formatter against a row that is
   * already stored and has already scaled every price for that symbol wrong.
   */
  it.each([256, 99, 1_000_001])('refuses a price_scale of %i — it is not a power of ten', (scale) => {
    expect(InstrumentSchema.safeParse({ ...XAUUSD, price_scale: scale }).success).toBe(false)
  })

  it('accepts a scale of 1, which is a power of ten and means whole units', () => {
    expect(InstrumentSchema.safeParse({ ...XAUUSD, price_scale: 1 }).success).toBe(true)
  })

  it.each(['price_scale', 'value_per_unit_minor', 'lot_step', 'min_lot'])(
    'refuses a %s of zero — each is a multiplier or a divisor in the position size',
    (field) => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, [field]: 0 }).success).toBe(false)
    },
  )

  it('refuses a fractional value_per_unit_minor — it is minor units, which are integers', () => {
    expect(InstrumentSchema.safeParse({ ...XAUUSD, value_per_unit_minor: 10_000.5 }).success).toBe(
      false,
    )
  })

  it('refuses a value_source the MT5 sync could not have produced', () => {
    expect(InstrumentSchema.safeParse({ ...XAUUSD, value_source: 'GUESSED' }).success).toBe(false)
  })

  it('refuses a lowercase symbol, so a query cannot silently find nothing', () => {
    expect(InstrumentSchema.safeParse({ ...XAUUSD, symbol: 'xauusd' }).success).toBe(false)
  })

  it('is strict — an unknown column is a schema that has drifted from the DDL', () => {
    expect(InstrumentSchema.safeParse({ ...XAUUSD, spread_points: 20 }).success).toBe(false)
  })

  /**
   * **A parsed row is what the calculator takes.** A compile-time assertion, because the two
   * shapes are declared in different files for good reasons — `InstrumentSpec` is the four numbers
   * a pure function needs, with no identity and no timestamps — and nothing else would notice if
   * one of the four were renamed on only one side.
   */
  it('satisfies the calculator’s InstrumentSpec', () => {
    const spec: InstrumentSpec = InstrumentSchema.parse(XAUUSD)
    expect(spec.value_per_unit_minor).toBe(10_000)
  })
})
