import { z } from 'zod'

import { decimalsFor } from '../price.ts'
import {
  BrokerAccountNumberSchema,
  FilledTicketSchema,
  IsoInstantSchema,
  MinorAmountSchema,
  ScaledPriceSchema,
  SymbolSchema,
  VolumeLotsSchema,
} from './primitives.ts'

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
 * **What evidence vouches for the figures** — and what each of the three now means, which is not what
 * it meant when the column was written (day 20).
 *
 * The column was added for a sync that was expected to arrive from `symbol_info`, on the owner's own
 * rule that tick values come from the terminal and a pip value is never hardcoded. It did arrive, and it
 * contradicted itself: Alpari's tick pair derives 1000 where its contract size derives 10000, so the
 * journal refuses it and `MT5` is **unreachable on his broker** (D-259).
 *
 *     SEEDED   typed in by hand when the table was created, and never checked against anything
 *     MT5      a terminal's `symbol_info` agreed, and `confirmed_login` says whose (migration 0010)
 *     MANUAL   a REAL FILL paid out what these figures predict, and the six `fill_` columns are it
 *
 * **`MANUAL` no longer means "a human corrected the figure".** Migration 0011 holds it if and only if a
 * fill is stored, and nothing in the app writes it any other way — so a figure corrected by hand has no
 * label today, which is correct, because nothing can correct one by hand either (there is no parameter
 * for a figure anywhere in `server/repository/instruments.ts`). The screen's word for it changed with the
 * meaning: `FARSI_COPY_REVIEW.md` §24 records that as a correction to §23's approved string.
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

/** The six columns that are the fill, in the order the table and the form read them. */
export const FILL_COLUMNS = [
  'fill_login',
  'fill_ticket',
  'fill_open_price_scaled',
  'fill_close_price_scaled',
  'fill_volume_lots_hundredths',
  'fill_profit_minor',
] as const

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

  /**
   * **The fill that proved these figures** — all six together, or all six null (migration 0011).
   *
   * A fill is evidence of a different kind from a specification reading: `symbol_info` is the broker
   * describing itself, and on his terminal it describes itself inconsistently (D-259), while a fill is
   * the broker having paid out. So it gets its own columns and its own login rather than borrowing
   * `confirmed_login`, which means *`symbol_info` agreed* and nothing else.
   *
   * Nullable but **not optional**: the columns exist on every row, so a row that arrives without them
   * is a column that was renamed or dropped, and that must fail here rather than quietly read
   * `undefined` (D-019).
   */
  fill_login: BrokerAccountNumberSchema.nullable(),
  /** `POSITION:<n>` or `DEAL:<n>`; an `ORDER:<n>` has not executed and proves nothing. */
  fill_ticket: FilledTicketSchema.nullable(),
  fill_open_price_scaled: ScaledPriceSchema.nullable(),
  fill_close_price_scaled: ScaledPriceSchema.nullable(),
  fill_volume_lots_hundredths: VolumeLotsSchema.nullable(),
  /** Signed — a losing fill proves the multiplier as well as a winning one — and never zero. */
  fill_profit_minor: MinorAmountSchema.nullable(),
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})
  /**
   * **`MANUAL` if and only if a fill is stored, which is migration 0011's CHECK said again here.**
   *
   * The schema is the guarantee; this is the message that arrives first, and it is the reason the two
   * cannot drift — a column added to one and forgotten in the other fails this file's own test.
   */
  .refine(
    (row) => FILL_COLUMNS.every((column) => (row[column] === null) === (row.value_source !== 'MANUAL')),
    'a MANUAL row carries all six fill columns, and any other row carries none of them',
  )

export type Instrument = z.infer<typeof InstrumentSchema>
export type ValueSource = z.infer<typeof ValueSourceSchema>
