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

/** An instant in UTC, `…Z` only — a history's `at` (0037's `card_revisions`, 0038's `day_moods`), held so at the table. */
export const UtcInstantSchema = z.iso.datetime({ offset: false })

/**
 * **An instant as 0088's form holds it** (`day_pauses`, D-1119; `scan_accounts`, D-1192): UTC, with milliseconds
 * (`toISOString()`) or none — never another fraction, which SQLite and `Date.parse` would round apart — and one both read.
 * The tables' two GLOBs and `unixepoch(…, 'subsec') IS NOT NULL`, mirrored; `UtcInstantSchema` takes any fraction.
 */
export const UtcStampSchema = z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/, 'expected a UTC instant, its milliseconds three digits or none')
  .refine((text) => !Number.isNaN(Date.parse(text)), 'expected a real instant')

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
 * **The broker login a journal account is bound to** — `null` until the first sync asks (D-244).
 *
 * An MT5 login is a number and the connector already reads it as one, so this is an integer: as text,
 * `'53080421'` and `' 53080421'` would be two different accounts. Positive, because a login is an
 * identifier and there is no zeroth account. Matches the DDL CHECK in migration 0008.
 */
export const BrokerAccountNumberSchema = z.int().positive()

/**
 * **The three MetaTrader objects that have a ticket**, in the order they occur in a trade's life.
 *
 * The namespace comes from the MT5 function the value came from — `orders_get` → `ORDER`,
 * `positions_get` → `POSITION`, `history_deals_get` → `DEAL` — and is never inferred from the card or
 * row that holds it (D-233). Written down once because **four** things read it: the ticket's own shape
 * below, the registry's `filledFromTerminal` (which kind a row of each namespace opens), migration
 * 0008's CHECK, and — since day 20 — migration 0011's, which narrows it to the two namespaces that can
 * have been filled.
 *
 * It lives in `primitives.ts` rather than beside the terminal's own shapes, where it was written, for
 * the ordinary reason the rest of this file exists: `schemas/terminal.ts` and `schemas/instrument.ts`
 * both need it, and one of them is upstream of the other.
 */
export const TICKET_NAMESPACES = ['ORDER', 'POSITION', 'DEAL'] as const

export type TicketNamespace = (typeof TICKET_NAMESPACES)[number]

/**
 * `ORDER:<n>`, `POSITION:<n>`, `DEAL:<n>` — shown in this form from the first moment it is visible, so
 * nobody reasons about a bare number (D-233, D-235).
 *
 * The alternation is built from `TICKET_NAMESPACES` rather than written out, so the list and the shape
 * cannot drift — the same arrangement as `CARD_KIND_IDS` and `CardKindIdSchema`.
 */
export const TicketSchema = z
  .string()
  .regex(new RegExp(`^(${TICKET_NAMESPACES.join('|')}):[1-9][0-9]*$`), 'expected ORDER:<n>, POSITION:<n> or DEAL:<n>')

export type Ticket = z.infer<typeof TicketSchema>

/**
 * **The ticket's number alone, for a sentence he reads** — `342040841`, not `DEAL:342040841` (owner's ruling,
 * 2026-10-08, the queue's 4a, D-325). Display only, and only where the kind beside it already says what the
 * number is (a `#trade` row's is a deal, a `#plan` row's an order). Everything that stores, compares or sends a
 * ticket keeps the namespace, which is the point of D-233.
 */
export function ticketNumber(ticket: Ticket): string {
  return ticket.slice(ticket.indexOf(':') + 1)
}

/**
 * **A ticket for something that has actually been EXECUTED** — a position or a deal, never a pending
 * order (day 20).
 *
 * `instruments` stores one of these as the fill that proved its figures, and an `ORDER:<n>` has paid
 * out nothing, so it proves nothing about what a price unit is worth. Written once here because three
 * things need the same narrowing: the row schema, the fill payload the route parses, and migration
 * 0011's `fill_ticket_is_a_filled_namespace` CHECK.
 */
export const FILLED_TICKET_NAMESPACES = ['POSITION', 'DEAL'] as const satisfies readonly TicketNamespace[]

export const FilledTicketSchema = TicketSchema.refine(
  (ticket) => FILLED_TICKET_NAMESPACES.some((namespace) => ticket.startsWith(`${namespace}:`)),
  'a fill carries a POSITION: or DEAL: ticket — an ORDER: has not been executed',
)

/**
 * **The broker's own wall clock, and nothing else** — `2026-10-06T11:35:33`, with no offset and no `Z`
 * (day 21, D-276).
 *
 * Deliberately NOT `IsoInstantSchema`, which requires an offset. This is the one string in the journal
 * that is a reading rather than an instant: MetaTrader stamps a deal with its server's clock, and the
 * journal stores that verbatim beside the instant it derives from it, so a later fault in the conversion
 * is recoverable rather than baked in (`PHASE2_MT5_FILL_SPEC.md` §5).
 *
 * **A trailing offset is refused**, because it is the one wrong value that would look right: `+03:00` on
 * the end would claim the journal knows a zone it may never have measured, and the whole of D-275 is
 * that the zone is measured or absent. Migration 0012's `broker_time_has_no_offset` CHECK says the same
 * thing in GLOB, so neither layer is the only thing standing between a card and a false claim.
 */
export const BrokerTimeSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/, 'expected the broker clock as YYYY-MM-DDTHH:MM:SS, with no offset')

/**
 * **Who saw a `#trade`'s stop being set** (0017, day 23C-2, Addendum A): the opening order itself, the recorder EA,
 * or this terminal's own log for the days before the recorder (D-320). Never a typed stop, whose source is null.
 */
export const StopSourceSchema = z.enum(['ORDER', 'RECORDER', 'TERMINAL_LOG'])

/**
 * An account's type. **SIM** is a simulator's practice account (SIM-1, migration 0045, D-737): it exists only in a SIM
 * journal's own data root — the WORK journal refuses to start on, or restore, a database holding one (SIM-D7).
 */
export const AccountTypeSchema = z.enum(['DEMO', 'LIVE', 'PROP', 'SIM'])

/** The types an account may be created with in each journal: his own never takes SIM, the simulator only SIM (SIM-D2). */
export const WORK_ACCOUNT_TYPES = ['DEMO', 'LIVE', 'PROP'] as const
export const SIM_ACCOUNT_TYPES = ['SIM'] as const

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
