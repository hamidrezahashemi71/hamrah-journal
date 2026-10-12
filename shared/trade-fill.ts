import { brokerStampIso, occurredAtFor } from './broker-clock.ts'
import type { ChosenOffset } from './clock-history.ts'
import type { PositionColumns } from './card-kinds/position.ts'
import type { Deal, DealEntry, DealType, OpeningOrder } from './schemas/deal.ts'
import type { Direction, Ticket } from './schemas/primitives.ts'
import { definitionFor } from './instrument-definition.ts'
import type { Instrument } from './schemas/instrument.ts'

/**
 * **The rules the `#trade` fill obeys, as functions of their inputs** (day 21) — the mirror of
 * `shared/terminal-fill.ts`, which does the same job for the `#plan`.
 *
 * Pure: no SQL, no `fs`, no clock (`CLAUDE.md` rule 8). As there, every decision here is about two sets
 * of numbers that came from two different machines, and a wrong answer is a card that *looks right*
 * with a figure in it that nobody typed.
 *
 * **It does not write.** It answers "may this deal be recorded, and with what?", and the caller shows
 * the answer to him before anything becomes a row. MetaTrader supplies a trade's **numbers**; it does
 * not supply its **existence** (D-024, D-026, D-045, D-251).
 */

/**
 * **A deal's own direction, which depends on which end of the position it is.**
 *
 * On an opening deal a BUY is a long position. On a closing deal a BUY is what closes a SHORT — the
 * same word, the opposite fact. That inversion is why this is a decision with a test and not a lookup
 * at the connector boundary: `deals.py` sends the broker's word and nothing more.
 *
 * Only the opening pair is written out, because only an opening deal can become a `#trade`
 * (`openedBy` below). The closing half belongs to the `#result` fill, which is day 23's, and writing it
 * here now would be a table nothing reads with no test that could tell whether it was right.
 */
const DIRECTION_OPENED_BY = { BUY: 'LONG', SELL: 'SHORT' } as const satisfies Record<DealType, Direction>

/** The one entry kind a `#trade` is filled from. The others are refused by name, never guessed. */
const OPENING_ENTRY = 'IN' satisfies DealEntry

/**
 * Why a deal cannot become a `#trade`. Each names the thing it refuses, because a refusal he cannot act
 * on is indistinguishable from the app being broken.
 */
export type TradeRefusal =
  /**
   * **The journal's instrument is never guessed from the broker's string** (D-252). No suffix stripping,
   * no prefix matching, and no falling back to the only seeded row because it is the only one.
   *
   * This is what refuses `US30`, which his broker charged him a commission on today and which the
   * journal deliberately has no row for (D-273: a second row would move the default instrument, and
   * that is day 22's session). The broker's exact string is carried so the refusal can say it.
   */
  | { reason: 'unknown-symbol'; symbol: string }
  /** D-253, verbatim: `437648` is 4376.48 at scale 100 and 43.7648 at 10000, and both look real. */
  | { reason: 'scale-mismatch'; symbol: string; terminalScale: number; journalScale: number }
  /**
   * Not the deal that opened a position. `OUT` and `OUT_BY` close one — a `#result` is filled from
   * those, and that is day 23 — and `INOUT` is a reversal, which a hedging account does not produce.
   * The word is carried rather than translated, so the refusal says what the broker called it.
   */
  | { reason: 'not-an-opening-deal'; entry: DealEntry }
  /**
   * The broker charged a fee, and the journal has no column for one. **Refused rather than dropped:**
   * on his account every deal's fee is exactly zero and the day's profit, commission and swap account
   * for the balance to the cent, so a fee would be money arriving from somewhere this journal cannot
   * record. A column that is always zero is the wrong answer (`PHASE2_MT5_FILL_SPEC.md` §17: a column
   * nothing reads is a column whose shape can be wrong without anyone finding out); losing the money
   * silently is a worse one.
   */
  | { reason: 'fee-charged'; fee_minor: number }
  /**
   * A live `#trade` in this account already holds this deal's ticket. §7 exists to stop one execution
   * being counted twice, and this is the pre-read that explains the index rather than letting it throw
   * (D-258, `assertTicketFree`).
   */
  | { reason: 'ticket-taken'; ticket: Ticket }

/**
 * What the `#trade` form opens with.
 *
 * Filled: symbol, direction, the entry price actually paid, and the volume actually sent — four facts,
 * not four choices (`PHASE2_PLAN_CARD_SPEC.md` Part 5), plus the two figures the broker charged, plus
 * the stop and the target **the order that opened this deal was carrying** (21C).
 *
 * **Why the stop comes from the order and not from the position.** A deal carries neither. A position
 * carries the *latest* pair, so a stop he moved to break-even would record a trade that risked nothing —
 * and his positions were all closed, so there was no position to read at all (D-280). The opening order
 * is the one row stamped with what was set at the fill, which is what a `#trade` records. Until 21C both
 * were simply empty, and a trade with no stop has no risk and no R:R: the two figures the card exists
 * for. Either may still be `null`, because either may genuinely not have been set.
 *
 * **Not filled, and correct to be empty:** the body and the timeframe, which are his judgement and
 * which MetaTrader has no opinion about.
 */
export interface TradeFill {
  seed: Pick<
    PositionColumns,
    | 'symbol'
    | 'direction'
    | 'entry_price_scaled'
    | 'volume_lots_hundredths'
    | 'stop_price_scaled'
    | 'target_price_scaled'
  >
  mt5_ticket: Ticket
  /**
   * The position this deal opened and the order that produced it — **numbers, not tickets**, and what
   * finds the `#plan` to link to.
   *
   * Both are carried because a plan may hold either namespace: one filled from an open position holds
   * `POSITION:<n>`, one filled from a pending order holds `ORDER:<n>`, and each is matched against the
   * field of the deal that names the same thing (`planForDeal`, `shared/deal-offers.ts`). In MT5 the two
   * numbers are normally equal, which would make one comparison do — and D-233 declined to depend on
   * that, so neither does this.
   */
  position_id: number
  order: number
  /** Signed minor units, read from the deal's own fields and never computed (see the note below). */
  commission_minor: number
  swap_minor: number
  /** The broker's wall clock, verbatim and with no offset on it — stored beside the instant. */
  broker_time: string
  /**
   * The instant the deal happened, in his own offset — or **null when the broker's clock could not be
   * measured** (owner's ruling, day 21).
   *
   * Null is not a failure and does not refuse the row: the fill is still offered, the broker's stamp is
   * still shown and stored, and the form's time stays `clockNow()` the way it does on any new card. What
   * null means is that nothing here will claim an instant it cannot derive — which is the whole of §5.
   */
  occurred_at: string | null
  /** **No measurement vouches for the deal's own date** (`offsetFor`, 23B-5, D-358) — false when `occurred_at` is null. */
  clock_assumed: boolean
  /**
   * The scale both systems agreed on. Carried rather than looked up again, so that anything *showing*
   * these integers formats them with the scale they were *checked* against: two lookups are two chances
   * to use a different row, and a price shown at the wrong scale looks like a real number (D-253).
   */
  scale: number
}

export type TradeFillOutcome = { ok: true; fill: TradeFill } | { ok: false; refusal: TradeRefusal }

/**
 * **Commission and swap are READ, never modelled** (day 21).
 *
 * His own history disproves the rule of thumb everyone starts with — including, for a day, its author,
 * who has since withdrawn it (owner's ruling, 2026-10-07). "Seven dollars per lot per side" holds at 0.01
 * lot on gold and nowhere else: the implied rate runs 7.00, 7.40, 7.50, 7.53 and 8.00 per lot across one
 * afternoon, and 1.00 on US30. The 0.01-lot cases agree with it **by rounding**, which is why a spot
 * check confirms it and a 0.15-lot deal does not. What actually fits all fourteen of his deals is a fraction of the notional — but
 * that is an observation about Alpari on one day, not a rule this journal may hold, and the moment it
 * were written down as code it would be wrong for somebody.
 *
 * So there is no rate, no per-lot constant and no arithmetic here: the deal's own `commission` and
 * `swap` fields are converted to minor units at the boundary and copied. The one thing this closes is
 * D-270's open question — that decision had to infer the commission by subtracting a balance from a
 * profit, and a number got by subtracting two others is not a reading.
 */
function instrumentFor(symbol: string, instruments: readonly Instrument[]): Instrument | undefined {
  return definitionFor(instruments, symbol) ?? undefined
}

/**
 * **What a `#trade` form opens with for this deal, or why it may not open at all.**
 *
 * @param offset the broker offset valid on the deal's own date (`offsetFor`), or null when the clock was not measured.
 * @param taken the tickets already held by a live `#trade` in this account — read from the store, never
 *   inferred from what this function has already answered.
 */
export function tradeFillFor(
  deal: Deal,
  openingOrder: OpeningOrder | null,
  instruments: readonly Instrument[],
  offset: ChosenOffset | null,
  taken: readonly Ticket[],
): TradeFillOutcome {
  /**
   * **The symbol is asked about first, and that is the owner's ruling of 2026-10-07** — reversing the
   * order this function shipped with, whose own test said *"what it is comes before what the journal
   * knows about it"*.
   *
   * What overruled it is what the closing-deal sentence actually promises: *"a result card will be
   * filled from it later"*. For **US30 that can never come true** — `cards.symbol REFERENCES
   * instruments`, so no card of any kind can hold a symbol the journal has no row for, and D-273 holds
   * that row until day 22. He pressed nothing and read a promise about a card that cannot exist. A
   * refusal that is true and merely unhelpful is better than one that is false, and the unknown symbol
   * is also the thing he can act on.
   *
   * `scale-mismatch` stays below the entry check, deliberately: it names a symbol the journal *does*
   * have, so a closing deal on it really is a closing deal first.
   */
  const instrument = instrumentFor(deal.symbol, instruments)
  if (instrument === undefined) {
    return { ok: false, refusal: { reason: 'unknown-symbol', symbol: deal.symbol } }
  }

  if (deal.entry !== OPENING_ENTRY) {
    return { ok: false, refusal: { reason: 'not-an-opening-deal', entry: deal.entry } }
  }

  if (deal.price_scale !== instrument.price_scale) {
    return {
      ok: false,
      refusal: {
        reason: 'scale-mismatch',
        symbol: deal.symbol,
        terminalScale: deal.price_scale,
        journalScale: instrument.price_scale,
      },
    }
  }

  if (deal.fee_minor !== 0) {
    return { ok: false, refusal: { reason: 'fee-charged', fee_minor: deal.fee_minor } }
  }

  if (taken.includes(deal.ticket)) {
    return { ok: false, refusal: { reason: 'ticket-taken', ticket: deal.ticket } }
  }

  return {
    ok: true,
    fill: {
      seed: {
        symbol: instrument.symbol,
        direction: DIRECTION_OPENED_BY[deal.deal_type],
        entry_price_scaled: deal.price_scaled,
        volume_lots_hundredths: deal.volume_lots_hundredths,
        /**
         * Null when the order was not read, and null when it carried no stop — **one meaning, which is
         * the honest one**: the journal does not know of a stop on this trade. The two cases are
         * distinguishable upstream and there is nothing a card could do differently with them, so they
         * are not distinguished here into a figure nobody set.
         */
        stop_price_scaled: openingOrder?.stop_scaled ?? null,
        target_price_scaled: openingOrder?.target_scaled ?? null,
      },
      mt5_ticket: deal.ticket,
      position_id: deal.position_id,
      order: deal.order,
      commission_minor: deal.commission_minor,
      swap_minor: deal.swap_minor,
      broker_time: brokerStampIso(deal.broker_time_unix),
      occurred_at: offset === null ? null : occurredAtFor(deal.broker_time_unix, offset.offset_minutes),
      clock_assumed: offset !== null && offset.assumed,
      scale: instrument.price_scale,
    },
  }
}
