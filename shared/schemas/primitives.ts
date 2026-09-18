import { z } from 'zod'

/**
 * The shapes every other schema is built from. Each one mirrors a DB CHECK constraint in
 * SPEC.md §3 — the CHECK is the guarantee, this is the message the user gets first.
 */

/** Row ids are generated (crypto.randomUUID), never supplied by a user. */
export const IdSchema = z.uuid()

/**
 * A LOCAL calendar day, 'YYYY-MM-DD'. SPEC.md §3.
 *
 * Zod validates the calendar too, so 2026-02-30 and 2023-02-29 are rejected here. The DB
 * CHECK is only a GLOB shape test, which means this is the *only* layer that catches an
 * impossible date — worth knowing before anyone trims it.
 */
export const LocalDaySchema = z.iso.date()

/**
 * An instant, ISO-8601, offset required. SPEC.md §3.
 *
 * `offset: true` accepts 'Z' and '±HH:MM' and rejects a naive timestamp. A naive one is
 * unrecoverable later: nothing downstream can tell which local moment it meant.
 */
export const IsoInstantSchema = z.iso.datetime({ offset: true })

/**
 * Money, in integer minor units. CLAUDE.md rule 1.
 *
 * Rejects 12.34, NaN and Infinity. Every field and variable holding one of these ends in
 * `_minor`; between the parser and the display formatter money is an integer and nothing else.
 */
export const MinorAmountSchema = z.int()

/**
 * An instrument price, as an integer scaled by that instrument's `price_scale`.
 *
 * `PHASE2_PLAN_CARD_SPEC.md` §3: money is integer minor units and a price needs exactly the same
 * treatment at a different scale, because gold trades at 4394.12 (2 decimals) and EURUSD at
 * 1.16752 (5). A float here would reintroduce the defect the whole codebase exists to avoid, in a
 * place the `_minor` guard did not look — it looks at `_scaled` now too (D-080).
 *
 * Positive, never merely non-negative: a price is a position on a chart, there is no such thing as
 * a negative one, and every one of these is a multiplier or a divisor in the position-size
 * calculation. Matches the DDL CHECK in migration 0002.
 */
export const ScaledPriceSchema = z.int().positive()

/** Lot size in hundredths: `1` is 0.01 lot. Positive — a zero-volume trade is not a trade. */
export const VolumeLotsSchema = z.int().positive()

/** Risk in basis points: `100` is 1.00%. Zero is legal; a negative risk is not a thing. */
export const RiskPctBpSchema = z.int().nonnegative()

/** Which side of the market. The stop is on the losing side of this, by definition of a stop. */
/**
 * An account's risk ceiling in basis points — `100` is 1.00%. Above zero, because a ceiling of 0% is
 * not a rule anyone keeps, and at most 100%. The DDL CHECK in 0005 says the same (D-138).
 */
export const RiskPctMaxBpSchema = z.int().min(1).max(10_000)

/** An account's daily loss limit, in basis points of the start-of-day balance — the same range (D-205). */
export const DailyLossMaxBpSchema = z.int().min(1).max(10_000)

/** An account's R:R floor in hundredths of R — `200` is 2.00, the unit `plannedRrHundredths` returns. */
export const RrMinHundredthsSchema = z.int().positive()

export const DirectionSchema = z.enum(['LONG', 'SHORT'])

/**
 * Which of the two risk boxes a person last typed in. **Display only** — both money and percent
 * are always shown (Part 2 §11); this records how to show the card the way it was entered.
 */
export const RiskInputModeSchema = z.enum(['MONEY', 'PERCENT'])

/**
 * Where a plan came from. `null` means hand-written, which is every plan today.
 *
 * Defined here in 11b although nothing writes it until the MetaTrader fill: its DB CHECK is
 * kind-conditional, SQLite cannot add one of those by `ALTER`, and deferring it would have cost a
 * second full rebuild of `cards` — which is the cascade hazard, run again.
 */
export const PlanSourceSchema = z.enum(['PENDING_ORDER', 'OPEN_POSITION'])

/**
 * An instrument symbol, as `instruments.symbol` holds it. Uppercase, no separators.
 *
 * The real guarantee is the foreign key; this is the message that arrives first, and it is what
 * stops `xauusd` reaching a query that would find nothing and report it as "no such instrument".
 */
export const SymbolSchema = z.string().regex(/^[A-Z0-9]{3,12}$/, 'expected a symbol like XAUUSD')

/**
 * **The broker login a journal account is bound to** — `null` until the first fill asks (D-244).
 *
 * An MT5 login is a number and the connector already reads it as one, so this is an integer: as text,
 * `'53080421'` and `' 53080421'` would be two different accounts. Positive, because a login is an
 * identifier and there is no zeroth account. Matches the DDL CHECK in migration 0008.
 */
export const BrokerAccountNumberSchema = z.int().positive()

export const AccountTypeSchema = z.enum(['DEMO', 'LIVE', 'PROP'])

export const TimeframeSchema = z.enum(['M1', 'M5', 'M15', 'M45', 'H1', 'H4', 'D1', 'W1'])

/** ISO-4217-shaped: three uppercase letters. */
export const CurrencySchema = z.string().regex(/^[A-Z]{3}$/, 'expected a 3-letter currency code')

export type Id = z.infer<typeof IdSchema>
export type LocalDay = z.infer<typeof LocalDaySchema>
export type IsoInstant = z.infer<typeof IsoInstantSchema>
export type MinorAmount = z.infer<typeof MinorAmountSchema>
export type AccountType = z.infer<typeof AccountTypeSchema>
export type Timeframe = z.infer<typeof TimeframeSchema>
export type Currency = z.infer<typeof CurrencySchema>
export type ScaledPrice = z.infer<typeof ScaledPriceSchema>
export type Direction = z.infer<typeof DirectionSchema>
export type RiskInputMode = z.infer<typeof RiskInputModeSchema>
export type PlanSource = z.infer<typeof PlanSourceSchema>
/** Not `Symbol` — that name is already the ECMAScript global, and shadowing it reads as a bug. */
export type InstrumentSymbol = z.infer<typeof SymbolSchema>
