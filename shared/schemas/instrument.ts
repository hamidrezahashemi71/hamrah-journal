import { z } from 'zod'

import { decimalsFor } from '../price.ts'
import {
  BrokerAccountNumberSchema,
  FilledTicketSchema,
  IdSchema,
  IsoInstantSchema,
  MinorAmountSchema,
  ScaledPriceSchema,
  SymbolSchema,
  VolumeLotsSchema,
} from './primitives.ts'
import { FRAME_WITHIN_CAP_MESSAGE, frameWithinCap, RiskFrameBpSchema } from './risk-frame.ts'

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
 * The finest scale a table takes — eight decimal places, the list in 0024's `exit_price_scale_is_a_power_of_ten` and
 * 0027's `price_scale_is_a_power_of_ten`. Held here so a scale the table would refuse is refused where it is read.
 */
const MAX_PRICE_SCALE = 100_000_000

/**
 * What a price is multiplied by to become an integer: 100 for XAUUSD, 100000 for a 5-decimal pair.
 *
 * **Refused unless it is a power of ten**, and by the same function the parser and the formatter
 * use, rather than by a second rule written here. `decimalsFor` is the thing that would otherwise
 * throw — deep inside a formatter, on a row that was already stored — and there is no sensible
 * number of decimal places for 256. A typo in a seeded row would otherwise store every price for
 * that symbol wrong, silently, for as long as the row existed.
 */
export const PriceScaleSchema = z.int().positive().max(MAX_PRICE_SCALE, 'a price has at most eight decimal places').refine(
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

/**
 * **What the terminal's `symbol_info` said when a definition was read from it** (migration 0027, INSTR-1) — all six
 * together, or all six null. A row carried over from before 0027 has none: its figures were seeded and proved on a
 * fill, and no reading was kept.
 *
 * `spec_tick_value_per_unit_minor` and `spec_contract_value_per_unit_minor` are the broker's two derivations of the
 * multiplier, kept as read. They need not agree (D-259); `value_per_unit_minor` is the one the row's evidence vouches for.
 */
export const SPEC_COLUMNS = [
  'spec_server',
  'spec_login',
  'spec_contract_value_per_unit_minor',
  'spec_tick_value_per_unit_minor',
  'max_lot',
  'spec_read_at',
] as const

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
  /**
   * **Whose definition this is** (migration 0027). The same symbol on two brokers is two rows, and they may differ in
   * every figure: FeneFX quotes XAUUSD to three decimals where Alpari quotes two.
   */
  account_id: IdSchema,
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
   * **A confirmation is one reading, from one terminal, logged in to one broker account** — on a row 0027 carried
   * over, possibly another account's. Recording only `value_source = 'MT5'` would say *a* terminal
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

  /** The broker's server as `account_info()` named it when the definition was read — which broker's definition this is. */
  spec_server: z.string().min(1).max(64).nullable(),
  /** The login whose terminal answered. */
  spec_login: BrokerAccountNumberSchema.nullable(),
  /** From `trade_contract_size × 100`, as read. */
  spec_contract_value_per_unit_minor: z.int().positive().nullable(),
  /** From `trade_tick_value ÷ trade_tick_size × 100`, as read. */
  spec_tick_value_per_unit_minor: z.int().positive().nullable(),
  /** In hundredths of a lot: the largest volume the broker takes in one order. Shown, never enforced. */
  max_lot: z.int().positive().nullable(),
  spec_read_at: IsoInstantSchema.nullable(),
  /**
   * **His risk frame for the symbol** (migration 0094, RISK-FRAME-1, `risk-frame.ts`) — not part of the definition: written
   * only by `setRiskFrame`, which never moves `updated_at`, the definition's evidence.
   *
   * The one place in this shape where absent is a value: **`default(null)` is for a backup written before 0094**, which has no
   * such key, and restores with no frame. A row READ from the table cannot arrive without them, because `INSTRUMENT_COLUMNS`
   * names both — a column renamed or dropped fails at the `SELECT`, which is the guarantee D-019 asks of the others here.
   */
  risk_per_trade_bp: RiskFrameBpSchema.nullable().default(null),
  day_loss_max_bp: RiskFrameBpSchema.nullable().default(null),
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
  /** Migration 0027's six `…_goes_with_its_server` CHECKs, and `a_read_definition_has_its_evidence`, said again here. */
  .refine(
    (row) => SPEC_COLUMNS.every((column) => (row[column] === null) === (row.spec_server === null)),
    'a definition read from a terminal carries all six of its reading, and any other row carries none of them',
  )
  .refine((row) => row.spec_server === null || row.value_source !== 'SEEDED', 'a definition read from a terminal says what vouches for it')
  /**
   * The rest of what the table refuses by name, so a row is refused HERE — before `defineInstrument` or a restore
   * starts writing — and not as a `SqliteError` from inside the write: 0010's `confirmed_login_iff_mt5`, 0011's
   * `fill_profit_is_not_zero`, and 0027's `spec_server_is_named` (`PriceScaleSchema` holds the scale's own bound).
   */
  .refine((row) => (row.value_source === 'MT5') === (row.confirmed_login !== null), 'an MT5 row names the login that confirmed it, and no other row names one')
  .refine((row) => row.fill_profit_minor !== 0, 'a fill that paid nothing proves nothing')
  .refine((row) => row.spec_server === null || !row.spec_server.includes(String.fromCharCode(0)), 'a server name holds no NUL')
  .refine((row) => row.max_lot === null || row.max_lot >= row.min_lot, 'the largest volume is not below the smallest')
  /** 0094's `instrument_trade_risk_within_day_cap`. */
  .refine(frameWithinCap, FRAME_WITHIN_CAP_MESSAGE)

export type Instrument = z.infer<typeof InstrumentSchema>
export type ValueSource = z.infer<typeof ValueSourceSchema>
