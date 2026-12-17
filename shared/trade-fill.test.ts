import { afterAll, describe, expect, it } from 'vitest'

import type { ChosenOffset } from './clock-history.ts'
import type { Deal, OpeningOrder } from './schemas/deal.ts'
import type { Instrument } from './schemas/instrument.ts'
import type { Ticket } from './schemas/primitives.ts'
import { tradeFillFor } from './trade-fill.ts'
import { NO_FRAME, NO_READING } from '../server/test-support/instrument-row.ts'

/**
 * **His own 2026-10-06 deals, as the broker reports them.** Login 53196379, Alpari-MT5-Demo, read
 * through the real connector against the live terminal — not invented, and not tidied:
 *
 *     DEAL:341997839  XAUUSD  BUY  IN   0.01 lot  4146.74  commission -0.07  11:35:33 broker time
 *     DEAL:342001982  XAUUSD  SELL OUT  0.01 lot  4152.00  profit 5.26       (the closing half)
 *     DEAL:342074340  XAUUSD  BUY  IN   0.15 lot  4173.53  commission -1.13
 *     DEAL:342046468  US30    BUY  IN   0.01 lot  51550.9  commission -0.01  (no instruments row)
 *
 * The 0.15-lot commission is the one to keep: -1.13, where "7 USD per lot per side" predicts -1.05.
 */

const XAUUSD: Instrument = {
  account_id: 'acct-his',
  ...NO_READING, ...NO_FRAME,
  symbol: 'XAUUSD',
  price_scale: 100,
  value_per_unit_minor: 10000,
  lot_step: 1,
  min_lot: 1,
  value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30',
  updated_at: '2026-09-12T00:00:00+03:30',
  confirmed_login: null,
  fill_login: null,
  fill_ticket: null,
  fill_open_price_scaled: null,
  fill_close_price_scaled: null,
  fill_volume_lots_hundredths: null,
  fill_profit_minor: null,
}

const JOURNAL = [XAUUSD] as const

const MEASURED: ChosenOffset = { offset_minutes: 180, assumed: false }
/** The clock this read could not measure: nothing is placed (the day-21 fallback). */
const UNMEASURED = null

const deal = (overrides: Partial<Deal> = {}): Deal => ({
  ticket: 'DEAL:341997839',
  order: 385735537,
  position_id: 385735537,
  symbol: 'XAUUSD',
  deal_type: 'BUY',
  entry: 'IN',
  price_scale: 100,
  price_scaled: 414674,
  volume_lots_hundredths: 1,
  commission_minor: -7,
  swap_minor: 0,
  profit_minor: 0,
  fee_minor: 0,
  broker_time_unix: 1791286533,
  ...overrides,
})

const NOTHING_TAKEN: readonly Ticket[] = []

/**
 * **No opening order was read for this deal** — written at every call site rather than defaulted (21C).
 *
 * A default would make "the journal knows of no stop" the quiet outcome of forgetting an argument. It is
 * a real state — his 0.15-lot opening is one — and it has to be chosen.
 */
const NO_ORDER = null

/**
 * **SYNTHETIC** — an opening order that carries a stop (D-319, the owner's ruling of 2026-10-08). His real
 * order `385735537` carried none (`HIS_ORDER` below); 4141.49 / 4151.99 is the exit deal's stop, borrowed so
 * the order-to-stop path stays proven under a name that does not claim to be his.
 */
const GOLD_ORDER: OpeningOrder = { order: 385735537, stop_scaled: 414149, target_scaled: 415199 }

/** His order `385735537`, as spike 21D read it off his terminal: `sl 0.00, tp 0.00` — no stop, no target. */
const HIS_ORDER: OpeningOrder = { order: 385735537, stop_scaled: null, target_scaled: null }

const originalTz = process.env.TZ

function inTehran(run: () => void): void {
  process.env.TZ = 'Asia/Tehran'
  try {
    run()
  } finally {
    process.env.TZ = originalTz
  }
}

afterAll(() => {
  process.env.TZ = originalTz
})

describe('his opening deal', () => {
  it('fills the four facts, the stop it was set with, the two costs and both times', () => {
    inTehran(() => {
      const outcome = tradeFillFor(deal(), GOLD_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
      expect(outcome).toEqual({
        ok: true,
        fill: {
          seed: {
            symbol: 'XAUUSD',
            direction: 'LONG',
            entry_price_scaled: 414674,
            volume_lots_hundredths: 1,
            // The order's, not the deal's — a deal carries neither (21C).
            stop_price_scaled: 414149,
            target_price_scaled: 415199,
          },
          mt5_ticket: 'DEAL:341997839',
          position_id: 385735537,
          // Both numbers, because a plan may hold either namespace — and on his terminal they coincide,
          // which is exactly the coincidence `target.ts` declines to depend on (D-233).
          order: 385735537,
          commission_minor: -7,
          swap_minor: 0,
          broker_time: '2026-10-06T11:35:33',
          occurred_at: '2026-10-06T12:05:33+03:30',
          clock_assumed: false,
          scale: 100,
        },
      })
    })
  })

  /**
   * **D-270's open question, closed from the field.** That decision could only infer the commission by
   * subtracting his balance movement (5.12) from the position's profit (5.26) and said so: *"a number
   * got by subtracting two others is not a reading."* This is the reading.
   */
  it('reads the commission rather than subtracting it', () => {
    const outcome = tradeFillFor(deal(), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.commission_minor).toBe(-7)
  })

  /**
   * **The rule in the brief is wrong, and this is the counter-example.** 0.15 lot at seven dollars a lot
   * is 1.05; the broker charged 1.13. Nothing in this codebase may hold a per-lot rate.
   */
  it('reads 1.13 on a 0.15-lot deal, not the 1.05 a per-lot rule predicts', () => {
    const outcome = tradeFillFor(
      deal({ ticket: 'DEAL:342074340', order: 385816903, position_id: 385816903, price_scaled: 417353, volume_lots_hundredths: 15, commission_minor: -113, broker_time_unix: 1791297973 }),
      NO_ORDER,
      JOURNAL,
      MEASURED,
      NOTHING_TAKEN,
    )
    expect(outcome.ok && outcome.fill.commission_minor).toBe(-113)
    expect(outcome.ok && outcome.fill.seed.volume_lots_hundredths).toBe(15)
  })

  it('reads a SELL opening as a short position', () => {
    const outcome = tradeFillFor(deal({ deal_type: 'SELL' }), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.seed.direction).toBe('SHORT')
  })

  it('carries a swap when there is one', () => {
    const outcome = tradeFillFor(deal({ swap_minor: -34 }), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.swap_minor).toBe(-34)
  })

  /**
   * **The stop and the target come from the order that opened the deal** (21C, the owner's ruling). A
   * deal carries neither, and until this a recorded `#trade` had no risk and no R:R — the two figures
   * the card exists to produce. The order here is SYNTHETIC (`GOLD_ORDER`); his own carried none.
   */
  it('seeds the stop and target the opening order carried', () => {
    const outcome = tradeFillFor(deal(), GOLD_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.seed.stop_price_scaled).toBe(414149)
    expect(outcome.ok && outcome.fill.seed.target_price_scaled).toBe(415199)
  })

  /** **His real order, as his terminal holds it** (D-319): it carried no stop, so the trade has none. */
  it('seeds no stop and no target when his opening order carried none', () => {
    const outcome = tradeFillFor(deal(), HIS_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.seed.stop_price_scaled).toBeNull()
    expect(outcome.ok && outcome.fill.seed.target_price_scaled).toBeNull()
  })

  it('seeds the six columns it fills and no others', () => {
    const outcome = tradeFillFor(deal(), GOLD_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && Object.keys(outcome.fill.seed).sort()).toEqual([
      'direction',
      'entry_price_scaled',
      'stop_price_scaled',
      'symbol',
      'target_price_scaled',
      'volume_lots_hundredths',
    ])
  })

  /**
   * **The journal knows of no stop on this trade** — which is what both an unread order and an order
   * with no stop set actually mean. `null`, never zero: a stop at zero is a trade that risked the whole
   * account, and it would read as a real figure (`no-absence-as-zero.test.ts`' subject).
   */
  it('leaves the stop empty when no order was read, and still offers the fill', () => {
    const outcome = tradeFillFor(deal(), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok).toBe(true)
    expect(outcome.ok && outcome.fill.seed.stop_price_scaled).toBeNull()
    expect(outcome.ok && outcome.fill.seed.target_price_scaled).toBeNull()
  })

  it('leaves the stop empty when the order carried none', () => {
    const bare: OpeningOrder = { order: 385735537, stop_scaled: null, target_scaled: null }
    const outcome = tradeFillFor(deal(), bare, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.seed.stop_price_scaled).toBeNull()
  })

  it('takes one side when only one was set', () => {
    const half: OpeningOrder = { order: 385735537, stop_scaled: 414149, target_scaled: null }
    const outcome = tradeFillFor(deal(), half, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.seed.stop_price_scaled).toBe(414149)
    expect(outcome.ok && outcome.fill.seed.target_price_scaled).toBeNull()
  })
})

describe('the clock, and what a fill does without one', () => {
  it('offers the fill with no instant when the broker clock could not be measured', () => {
    const outcome = tradeFillFor(deal(), NO_ORDER, JOURNAL, UNMEASURED, NOTHING_TAKEN)
    expect(outcome.ok).toBe(true)
    expect(outcome.ok && outcome.fill.occurred_at).toBeNull()
  })

  /**
   * The raw stamp is stored **either way**, which is the point of keeping it verbatim: an unmeasurable
   * clock loses the derived instant and nothing else, so the day the derivation is fixed the evidence is
   * still there (§5).
   */
  it('still stores the broker stamp verbatim when the clock is unmeasurable', () => {
    const outcome = tradeFillFor(deal(), NO_ORDER, JOURNAL, UNMEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.broker_time).toBe('2026-10-06T11:35:33')
  })

  it('moves the instant with the measured offset, and nothing else about the fill', () => {
    inTehran(() => {
      const summer = tradeFillFor(deal(), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
      const winter = tradeFillFor(deal(), NO_ORDER, JOURNAL, { offset_minutes: 120, assumed: false }, NOTHING_TAKEN)
      expect(summer.ok && summer.fill.occurred_at).toBe('2026-10-06T12:05:33+03:30')
      expect(winter.ok && winter.fill.occurred_at).toBe('2026-10-06T13:05:33+03:30')
      // The stamp is the broker's and the offset is ours, so the one cannot move the other.
      expect(summer.ok && summer.fill.broker_time).toBe('2026-10-06T11:35:33')
      expect(winter.ok && winter.fill.broker_time).toBe('2026-10-06T11:35:33')
    })
  })
})

describe('refusals, each naming what it saw', () => {
  /** US30. His broker charged him on it today; the journal has no row for it (D-273). */
  it('refuses an instrument the journal does not have, naming the broker’s exact string', () => {
    const outcome = tradeFillFor(
      deal({ ticket: 'DEAL:342046468', symbol: 'US30', price_scale: 10, price_scaled: 515509, commission_minor: -1 }),
      NO_ORDER,
      JOURNAL,
      MEASURED,
      NOTHING_TAKEN,
    )
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'unknown-symbol', symbol: 'US30' } })
  })

  it('does not fall back to the only row it has', () => {
    const outcome = tradeFillFor(deal({ symbol: 'XAUUSD.m' }), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'unknown-symbol', symbol: 'XAUUSD.m' } })
  })

  it('refuses a scale the two systems disagree about, naming both', () => {
    const outcome = tradeFillFor(deal({ price_scale: 10000 }), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({
      ok: false,
      refusal: { reason: 'scale-mismatch', symbol: 'XAUUSD', terminalScale: 10000, journalScale: 100 },
    })
  })

  it.each(['OUT', 'OUT_BY', 'INOUT'] as const)('refuses a %s deal by the word the broker used', (entry) => {
    const outcome = tradeFillFor(deal({ entry }), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'not-an-opening-deal', entry } })
  })

  it('refuses the closing half of his own position', () => {
    const outcome = tradeFillFor(
      deal({ ticket: 'DEAL:342001982', deal_type: 'SELL', entry: 'OUT', price_scaled: 415200, profit_minor: 526 }),
      NO_ORDER,
      JOURNAL,
      MEASURED,
      NOTHING_TAKEN,
    )
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'not-an-opening-deal', entry: 'OUT' } })
  })

  it('refuses a fee rather than dropping the money, naming the figure', () => {
    const outcome = tradeFillFor(deal({ fee_minor: -25 }), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'fee-charged', fee_minor: -25 } })
  })

  it('refuses a ticket a live trade already holds, naming it', () => {
    const outcome = tradeFillFor(deal(), NO_ORDER, JOURNAL, MEASURED, ['DEAL:341997839'])
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'ticket-taken', ticket: 'DEAL:341997839' } })
  })

  it('does not refuse a ticket held in some other namespace', () => {
    // A `#plan` filled from the same position holds POSITION:385735537, and should (D-235).
    expect(tradeFillFor(deal(), NO_ORDER, JOURNAL, MEASURED, ['POSITION:385735537']).ok).toBe(true)
  })

  /**
   * **Order matters, and this pins it — the other way round since 21C** (the owner's ruling, from the
   * live screen).
   *
   * It used to assert `not-an-opening-deal` here, on the ground that what a row *is* comes before what
   * the journal knows about it. What overruled that is what the closing-deal sentence **promises**: *"a
   * result card will be filled from it later."* For US30 that can never come true — `cards.symbol`
   * REFERENCES `instruments`, so no card of any kind can hold a symbol the journal has no row for, and
   * D-273 holds that row until day 22. He read a promise about a card that cannot exist. The unknown
   * symbol is both true and the thing he can act on.
   *
   * The deal is **constructed** from his real US30 row with `entry: 'OUT'`: his account has such a deal,
   * and its other figures were never measured, so they are not invented here or in the snapshot fixture.
   */
  it('refuses a closing deal on an unknown symbol by naming the symbol', () => {
    const outcome = tradeFillFor(deal({ symbol: 'US30', price_scale: 10, entry: 'OUT' }), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'unknown-symbol', symbol: 'US30' } })
  })

  /**
   * **And a closing deal on a symbol the journal DOES have is still a closing deal.** The ruling moved
   * one check, not the principle: a `#result` really will be filled from this row (day 23), so the
   * sentence promising one is true here.
   */
  it('still refuses the closing half of a known symbol as a closing deal', () => {
    const outcome = tradeFillFor(deal({ entry: 'OUT', price_scale: 10000 }), NO_ORDER, JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'not-an-opening-deal', entry: 'OUT' } })
  })
})
