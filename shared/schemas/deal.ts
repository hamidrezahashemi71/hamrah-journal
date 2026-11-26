import { z } from 'zod'

import { DayOrderRefusalSchema, DayOrderSchema } from './day-order.ts'
import { DealRefusalSchema } from './deal-refusal.ts'
import { PriceScaleSchema } from './instrument.ts'
import type { TerminalSide } from './terminal.ts'
import {
  BrokerAccountNumberSchema,
  CurrencySchema,
  MinorAmountSchema,
  ScaledPriceSchema,
  TicketSchema,
  VolumeLotsSchema,
} from './primitives.ts'

/**
 * **What the connector says about executed deals** (day 21) — the shape the `#trade` fill reads.
 *
 * A separate call from the snapshot, and a separate shape, because they answer different questions:
 * `/snapshot` is what the terminal holds *now*, and this is what it *did*. The fill needs the second,
 * and `#/terminal`'s page has no business reading a trading history to display a list of open orders.
 *
 * Every number is an integer on the way in (`PHASE2_MT5_FILL_SPEC.md` §6) — including, for the first
 * time in this project, money the broker charged. `commission_minor` and `swap_minor` are signed and
 * may be zero: a commission is negative, an intraday swap is nothing, and an opening deal's profit is
 * exactly nothing. None of the three is a fault, so none may be refused.
 *
 * **The broker's own stamp crosses unconverted**, as a whole number of seconds on the broker's clock.
 * It is `broker_time_unix` rather than a date-time string because the connector has no business
 * claiming a zone it has not measured — `shared/broker-clock.ts` is where that is decided, and
 * `brokerStampIso` is where this becomes something a person can read.
 */

/** A symbol as the broker names it — not `SymbolSchema`, which is the journal's own, stricter spelling. */
export const BrokerSymbolSchema = z.string().min(1).max(32)

/**
 * **`BALANCE` is absent on purpose.** The connector leaves his deposits out of the list and reports how
 * many it left out, so a deal that reaches this schema is always an execution. A `BALANCE` member here
 * would be a branch nothing could ever take, and a refusal written for it would be a sentence no one
 * would ever see to correct.
 */
export const DealTypeSchema = z.enum(['BUY', 'SELL'])

/**
 * All four of MetaTrader's entry kinds, because all four are real. Which of them a `#trade` may be
 * filled from is the journal's decision (`shared/trade-fill.ts`), and it refuses the others by the word
 * rather than by a number.
 */
export const DealEntrySchema = z.enum(['IN', 'OUT', 'INOUT', 'OUT_BY'])

/**
 * **Which side of a position a deal stands for — the classifier** (day 23B-1c), read by the registry's
 * `kindFilledFrom` and by the day sync's engine, and by nothing else.
 *
 * - `IN` opens a position.
 * - `OUT` closes one, and so does `OUT_BY`: a close-by writes one `OUT_BY` deal per position, each with its
 *   own profit, so each is a real close.
 * - `INOUT` is a **reversal**, which closes one position and opens another in a single deal. It is neither
 *   side, so it is `null` and the caller refuses it by name. A hedging account, which his is, never
 *   produces one.
 *
 * **Its own entry, and nothing else.** Not its profit (an opening deal's is zero, and so may a closing
 * one's be), not its time, not whether a sibling deal is in the read. 342040905 closed its position eleven
 * seconds after it opened, and it is a closing deal: `FARSI_COPY_REVIEW.md` §31 once cited it as one that
 * is not, and `deal.test.ts` holds it as the case that says otherwise.
 */
export function sideOfDeal(entry: DealEntry): TerminalSide | null {
  if (entry === 'IN') return 'opening'
  if (entry === 'OUT' || entry === 'OUT_BY') return 'closing'
  return null
}

export const DealSchema = z.strictObject({
  /** Narrowed the way `TerminalOrderSchema` narrows its own: a deal row carries a `DEAL:` ticket. */
  ticket: TicketSchema.refine((ticket) => ticket.startsWith('DEAL:'), 'an executed deal carries a DEAL: ticket'),
  /**
   * The order that produced this deal, and the position it belongs to — bare numbers, never tickets.
   *
   * They are here so that a `#plan` holding `ORDER:<n>` can find its deal by **asking the deal**, rather
   * than by assuming MetaTrader numbers a position after the order that opened it. That assumption is
   * true on his terminal — measured — and D-233 declined to depend on it, which these two fields are
   * what makes possible. No ticket is ever built out of either (D-233: the namespace is written once, at
   * the boundary, from the function the value came from).
   */
  order: z.int().positive(),
  position_id: z.int().positive(),
  symbol: BrokerSymbolSchema,
  deal_type: DealTypeSchema,
  entry: DealEntrySchema,
  price_scale: PriceScaleSchema,
  price_scaled: ScaledPriceSchema,
  volume_lots_hundredths: VolumeLotsSchema,
  /** Signed, and zero is a real answer — see the note at the top of this file. */
  commission_minor: MinorAmountSchema,
  swap_minor: MinorAmountSchema,
  profit_minor: MinorAmountSchema,
  /**
   * Zero on every deal his broker has ever charged him, and read anyway. The journal has no column for
   * a fee, so `trade-fill.ts` **refuses** a deal that carries one rather than dropping the money: a
   * figure that is always zero is not a figure that may be assumed away.
   */
  fee_minor: MinorAmountSchema,
  /** Whole seconds on the BROKER's clock, verbatim. Not an instant until something measures the offset. */
  broker_time_unix: z.int().positive(),
  /**
   * **MetaTrader's own number for why the deal happened** (EXIT-PRICE part 1, D-459) — what says a closing deal was
   * the stop or the target. Which numbers the journal tells apart is `exitReasonOf`'s (`exit-facts.ts`).
   *
   * **Optional, and that is the point**: a connector from before it does not send the key, and its reading must stay
   * readable. Absent is *not read* — never a reason of its own.
   */
  reason: z.int().nonnegative().optional(),
})

/**
 * **A deposit or a withdrawal** — a balance row of the deal history (day 23B-2). Its ticket, its broker stamp and
 * its signed amount (a deposit positive, a withdrawal negative), and nothing else: the broker's comment is free text
 * nobody reads. Not a `Deal` — it has no symbol, price or volume, and is not a candidate for any card a trade fills.
 */
export const BalanceDealSchema = z.strictObject({
  ticket: TicketSchema.refine((ticket) => ticket.startsWith('DEAL:'), 'a balance row carries a DEAL: ticket'),
  broker_time_unix: z.int().positive(),
  amount_minor: MinorAmountSchema,
})

/**
 * **The stop and the target the order that opened a deal was carrying** (21C).
 *
 * A deal has no `sl` and no `tp` at all — MetaTrader keeps them on the order — so without this a
 * recorded `#trade` has no risk and no R:R, which are the two figures the card exists to produce.
 *
 * **Three fields, and `order` is not a ticket.** It is the bare number the deal's own `order` field
 * names, matched against it; nothing mints an `ORDER:<n>` from this, which is why reading a second
 * history surface needed no extension of D-233. No symbol and no scale either: the deal carries both,
 * and the connector refuses a pairing whose symbol disagrees at the one point where both rows are in
 * hand.
 *
 * **Both prices are nullable because MetaTrader reports `0.0` for a stop that was never set**, and
 * absent is what that means. A stop at zero and no stop are not the same card.
 */
export const OpeningOrderSchema = z.strictObject({
  order: z.int().positive(),
  stop_scaled: ScaledPriceSchema.nullable(),
  target_scaled: ScaledPriceSchema.nullable(),
})

/**
 * One reading of a symbol's last-quote time, beside the host clock as it stood at that call.
 *
 * The pair is the measurement. Neither number means anything alone: the quote time is the broker's
 * clock, the host reading is his, and the difference is the offset plus however stale the quote is.
 */
export const ClockSampleSchema = z.strictObject({
  symbol: BrokerSymbolSchema,
  quote_time: z.int().nonnegative(),
  host_unix_ms: z.int().positive(),
})

/**
 * The samples, and one later re-read of a symbol already sampled.
 *
 * **The refinement is D-264's lesson, one layer along:** a re-read of a symbol that was never sampled
 * cannot be compared with anything, so it is not a clock the journal may refuse for being stale — it is
 * a connector that answered about something else. That makes the whole reading `unreadable`, which is
 * where a defect belongs (D-241), rather than a verdict in the clock's own union.
 */
export const ClockSamplesSchema = z
  .strictObject({
    samples: z.array(ClockSampleSchema),
    recheck: ClockSampleSchema.nullable(),
  })
  .refine(
    (clock) => clock.recheck === null || clock.samples.some((sample) => sample.symbol === clock.recheck?.symbol),
    'the re-read names a symbol that was never sampled, so nothing can be compared with it',
  )

export const DealsSnapshotSchema = z.strictObject({
  account: z.strictObject({
    number: BrokerAccountNumberSchema,
    company: z.string(),
    server: z.string(),
    currency: CurrencySchema,
    trade_mode: z.enum(['DEMO', 'CONTEST', 'REAL']),
    /** `account_info()`'s BALANCE, not equity (day 23B-2): compared with the journal's, never stored (D-003). */
    balance_minor: MinorAmountSchema,
  }),
  deals: z.array(DealSchema),
  /**
   * The deals that would not convert, by ticket. **Defaulted, and that is the point**: a connector from before
   * 2026-10-13 does not send the key (it failed the whole read instead), and its reading must stay readable.
   */
  deals_refused: z.array(DealRefusalSchema).default([]),
  /**
   * **Written by the journal, never by the connector** (`withoutRefusedPositions`): the broker stamps of every deal held
   * back — the refused ones and the rest of their positions. Reported rather than silently dropped, as the balance rows'
   * stamps are below, because when the account first traded is asked of every trade (`tradeStampsOf`).
   */
  withheld_times: z.array(z.int().nonnegative()).default([]),
  /**
   * The opening orders of the deals above, for their stops and targets alone (21C).
   *
   * **Shorter than `deals` is normal, not a gap.** Only the deals the connector kept have their orders
   * looked up, a closing deal's order is not one of them, and an order the terminal does not return
   * leaves that deal's stop empty with the fill still offered. Keyed by `order`, matched against the
   * deal's own field — never by position, and never by MetaTrader's numbering convention.
   */
  opening_orders: z.array(OpeningOrderSchema),
  /** Every order of the window and every active one, for the day sync (23A, `day-order.ts`). */
  orders: z.array(DayOrderSchema),
  orders_refused: z.array(DayOrderRefusalSchema),
  /** Whether the terminal held its broker when it read `orders`, asked after them (EXEC-SENT-1, D-1101): reported, never
   * a refusal. Absent from a connector before it — then the orders' absence proves nothing. Read by nothing yet. */
  connected: z.boolean().optional(),
  /**
   * The broker stamps of the balance rows left out — his ten deposits, on the day this was built.
   * Reported rather than silently dropped: a deposit is not a candidate for a trade, and a list that is
   * quietly shorter than the broker's History tab is a list he cannot check.
   *
   * **Stamps, not a count** (day 23A, HAMRAH_DAY_SYNC_SPEC Addendum B): the window is three days wide
   * (D-282), so a count here would charge yesterday's deposit to today's tab. The journal decides which
   * fall on which day.
   */
  balance_deal_times: z.array(z.int().nonnegative()),
  /** The same balance rows, whole (day 23B-2): what reconciliation names and what 23B-3 will sync as rows. */
  balance_deals: z.array(BalanceDealSchema),
  clock: ClockSamplesSchema,
})

/** The same three states as a terminal reading, for the same reasons (`terminal.ts`, D-241). */
export const DealsReadingSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('absent'), reason: z.enum(['connector', 'terminal']) }),
  z.strictObject({ state: z.literal('unreadable'), detail: z.string() }),
  z.strictObject({ state: z.literal('refused'), detail: z.string() }),
  z.strictObject({ state: z.literal('present'), snapshot: DealsSnapshotSchema }),
])

export type Deal = z.infer<typeof DealSchema>
export type BalanceDeal = z.infer<typeof BalanceDealSchema>
export type OpeningOrder = z.infer<typeof OpeningOrderSchema>
export type DealType = z.infer<typeof DealTypeSchema>
export type DealEntry = z.infer<typeof DealEntrySchema>
export type ClockSample = z.infer<typeof ClockSampleSchema>
export type ClockSamples = z.infer<typeof ClockSamplesSchema>
export type DealsSnapshot = z.infer<typeof DealsSnapshotSchema>
export type DealsReading = z.infer<typeof DealsReadingSchema>
