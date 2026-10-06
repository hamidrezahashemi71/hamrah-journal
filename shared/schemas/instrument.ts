import { z } from 'zod'

import { decimalsFor } from '../price.ts'
import { IsoInstantSchema, SymbolSchema } from './primitives.ts'

/**
 * An `instruments` row — what the app is allowed to know about a tradable symbol.
 *
 * **A small table, not an engine** (`PHASE2_PLAN_CARD_SPEC.md` §4). It holds the four numbers the
 * position-size calculation needs and nothing else: no live prices, no sessions, no contract
 * specifications. One row today, which is his entire trading universe.
 *
 * The narrowed `InstrumentSpec` in `shared/risk.ts` is the calculator's view of this shape — four
 * fields, no identity and no bookkeeping, because a pure function has no business knowing when a
 * row was written. A row parsed here is assignable to it, and a unit test says so, so the two
 * cannot drift.
 */

/**
 * Where the figures came from, and the reason this column exists before anything reads it.
 *
 * They are destined to come from MT5's `symbol_info` — the owner's own rule is that tick values
 * come from the terminal and a pip value is never hardcoded. When that arrives, a row a human
 * corrected and a row the terminal supplied are **different evidence**, and the sync must not
 * silently overwrite a deliberate manual correction. Recording the source costs a column now;
 * discovering the conflict later costs a debugging session.
 */
export const ValueSourceSchema = z.enum(['SEEDED', 'MANUAL', 'MT5'])

/**
 * What a price is multiplied by to become an integer: 100 for XAUUSD, 100000 for a 5-decimal pair.
 *
 * **Refused unless it is a power of ten**, and by the same function the parser and the formatter
 * use, rather than by a second rule written here. `decimalsFor` is the thing that would otherwise
 * throw — deep inside a formatter, on a row that was already stored — and there is no sensible
 * number of decimal places for 256. A typo in a seeded row would otherwise store every price for
 * that symbol wrong, silently, for as long as the row existed.
 */
export const PriceScaleSchema = z.int().positive().refine(
  (value) => {
    try {
      decimalsFor(value)
      return true
    } catch {
      return false
    }
  },
  { message: 'price_scale must be a power of ten, like 100 or 100000' },
)

export const InstrumentSchema = z.strictObject({
  symbol: SymbolSchema,
  price_scale: PriceScaleSchema,
  /**
   * Account-currency minor units per **1.00 price unit** per **1.00 lot** — deliberately never
   * "per pip". Alpari calls a gold pip 0.01 while much of the industry says 0.10, and defining the
   * constant per price unit removes that argument entirely. XAUUSD is 10000, meaning $100.00.
   */
  value_per_unit_minor: z.int().positive(),
  /** In hundredths of a lot: `1` is a 0.01 step. The volume is always floored to this. */
  lot_step: z.int().positive(),
  /** In hundredths of a lot. Below this the trade cannot be placed at all, and is refused. */
  min_lot: z.int().positive(),
  value_source: ValueSourceSchema,
  /**
   * The MetaTrader login the figures above were checked against, or null when no terminal has
   * confirmed them (migration 0010).
   *
   * **`instruments` is global; a confirmation is not.** It is one reading, from one terminal,
   * logged in to one broker account. Recording only `value_source = 'MT5'` would say *a* terminal
   * agreed and leave out the part a later reader needs — whose. The schema holds `MT5` if and only
   * if a login is named, so the two cannot drift apart.
   */
  confirmed_login: z.int().positive().nullable(),
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})

export type Instrument = z.infer<typeof InstrumentSchema>
export type ValueSource = z.infer<typeof ValueSourceSchema>
