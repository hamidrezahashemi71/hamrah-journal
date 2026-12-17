import { describe, expect, it } from 'vitest'

import { InstrumentSchema } from './instrument.ts'
import type { InstrumentSpec } from '../risk.ts'
import { FIXTURE_ACCOUNT_ID, NO_FRAME, NO_READING, withoutColumns } from '../../server/test-support/instrument-row.ts'

const XAUUSD = {
  account_id: FIXTURE_ACCOUNT_ID,
  ...NO_READING,
  ...NO_FRAME,
  symbol: 'XAUUSD',
  price_scale: 100,
  value_per_unit_minor: 10_000,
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

  /**
   * **Migration 0011's invariant, said again in Zod** (day 20). All six fill columns or none, tied to
   * `MANUAL` — so a column added to the table and forgotten in the schema fails here rather than
   * arriving as `undefined` on a row the risk calculation reads.
   */
  describe('the fill that confirmed the figures', () => {
    const FILL = {
      value_source: 'MANUAL',
      fill_login: 53_196_379,
      fill_ticket: 'POSITION:385735537',
      fill_open_price_scaled: 414_674,
      fill_close_price_scaled: 415_200,
      fill_volume_lots_hundredths: 1,
      fill_profit_minor: 526,
    }

    it('accepts a MANUAL row carrying his whole fill', () => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...FILL }).success).toBe(true)
    })

    it('refuses MANUAL with no fill behind it', () => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, value_source: 'MANUAL' }).success).toBe(false)
    })

    it.each(Object.keys(FILL).filter((key) => key !== 'value_source'))('refuses a MANUAL row missing %s', (column) => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...FILL, [column]: null }).success).toBe(false)
    })

    it('refuses a fill on a row no fill confirmed', () => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, fill_login: 53_196_379 }).success).toBe(false)
    })

    /** An `ORDER:<n>` has not been executed, so it has paid nothing and proves nothing (D-233). */
    it('refuses an ORDER ticket as the fill', () => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...FILL, fill_ticket: 'ORDER:385735537' }).success).toBe(false)
    })

    /** Nullable, never optional: a missing column is a renamed column, and must fail loudly (D-019). */
    it('refuses a row with the fill columns absent altogether', () => {
      const withoutOne: Record<string, unknown> = { ...XAUUSD }
      delete withoutOne.fill_login
      expect(InstrumentSchema.safeParse(withoutOne).success).toBe(false)
    })
  })

  /**
   * **Migration 0027's reading, said again in Zod** (INSTR-1): the six `spec_` columns together or not at all, on a
   * row that says what vouches for it. `migrate-instruments-per-account.integration.test.ts` holds the same rows
   * against the CHECKs, so neither can be loosened alone.
   */
  describe('what the terminal said when the definition was read', () => {
    // A three-decimal XAUUSD whose two derivations agree — synthetic, a broker shaped like the second one he met.
    const READING = {
      price_scale: 1000,
      value_source: 'MT5',
      confirmed_login: 96_938,
      spec_server: 'FeneFX-Server',
      spec_login: 96_938,
      spec_contract_value_per_unit_minor: 10_000,
      spec_tick_value_per_unit_minor: 10_000,
      max_lot: 10_000,
      spec_read_at: '2026-10-12T10:00:00+03:30',
    }

    it('accepts a definition carrying its whole reading, and belonging to an account', () => {
      expect(InstrumentSchema.parse({ ...XAUUSD, ...READING })).toEqual({ ...XAUUSD, ...READING })
    })

    it.each(Object.keys(NO_READING))('refuses a reading missing %s', (column) => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...READING, [column]: null }).success).toBe(false)
    })

    it.each(Object.keys(NO_READING).filter((column) => column !== 'spec_server'))('refuses %s alone on a row no terminal was read for', (column) => {
      const value = READING[column as keyof typeof READING]
      expect(InstrumentSchema.safeParse({ ...XAUUSD, [column]: value }).success).toBe(false)
    })

    it('refuses a reading on a SEEDED row — a definition read from a terminal says what vouches for it', () => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...READING, value_source: 'SEEDED', confirmed_login: null }).success).toBe(false)
    })

    it('refuses a largest volume below the smallest, and accepts one equal to it', () => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...READING, min_lot: 10, max_lot: 9 }).success).toBe(false)
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...READING, min_lot: 10, max_lot: 10 }).success).toBe(true)
    })

    it('refuses a server with no name, and one longer than 64', () => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...READING, spec_server: '' }).success).toBe(false)
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...READING, spec_server: 'x'.repeat(65) }).success).toBe(false)
    })

    it('refuses a row with no account, and one whose account is not an id', () => {
      expect(InstrumentSchema.safeParse(withoutColumns(XAUUSD, 'account_id')).success).toBe(false)
      expect(InstrumentSchema.safeParse({ ...XAUUSD, account_id: 'alpari' }).success).toBe(false)
    })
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

  /**
   * **His risk frame** (migration 0094, RISK-FRAME-1): 0094's three CHECKs said again, so a frame the table would refuse is
   * refused before a restore writes. `migrate-risk-frame.integration.test.ts` holds the same values against the table.
   */
  describe('his risk frame', () => {
    it.each([
      [{ risk_per_trade_bp: 50, day_loss_max_bp: null }], [{ risk_per_trade_bp: null, day_loss_max_bp: 300 }],
      [{ risk_per_trade_bp: 50, day_loss_max_bp: 100 }], [{ risk_per_trade_bp: 100, day_loss_max_bp: 100 }], [{ risk_per_trade_bp: 1, day_loss_max_bp: 10_000 }],
    ])('takes %o', (frame) => {
      expect(InstrumentSchema.parse({ ...XAUUSD, ...frame })).toEqual({ ...XAUUSD, ...frame })
    })

    it.each([
      [{ risk_per_trade_bp: 150, day_loss_max_bp: 100 }], [{ risk_per_trade_bp: 0 }], [{ day_loss_max_bp: 10_001 }], [{ risk_per_trade_bp: 1.5 }], [{ day_loss_max_bp: '100' }],
    ])('refuses %o', (frame) => {
      expect(InstrumentSchema.safeParse({ ...XAUUSD, ...frame }).success).toBe(false)
    })

    /** The one place absent is a value: a backup written before 0094 has no such key, and restores with no frame. */
    it('reads a row with neither key as one with no frame', () => {
      expect(InstrumentSchema.parse(withoutColumns(XAUUSD, 'risk_per_trade_bp', 'day_loss_max_bp'))).toEqual(XAUUSD)
    })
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
