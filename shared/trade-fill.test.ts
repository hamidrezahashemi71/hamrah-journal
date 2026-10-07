import { afterAll, describe, expect, it } from 'vitest'

import type { BrokerClock } from './broker-clock.ts'
import type { Deal } from './schemas/deal.ts'
import type { Instrument } from './schemas/instrument.ts'
import type { Ticket } from './schemas/primitives.ts'
import { tradeFillFor } from './trade-fill.ts'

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

const MEASURED: BrokerClock = { state: 'measured', offset_minutes: 180 }
const UNMEASURED: BrokerClock = { state: 'unmeasurable', reason: 'quote-not-advancing', detail: 'the market is closed' }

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
  it('fills the four facts, the two costs and both times', () => {
    inTehran(() => {
      const outcome = tradeFillFor(deal(), JOURNAL, MEASURED, NOTHING_TAKEN)
      expect(outcome).toEqual({
        ok: true,
        fill: {
          seed: {
            symbol: 'XAUUSD',
            direction: 'LONG',
            entry_price_scaled: 414674,
            volume_lots_hundredths: 1,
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
    const outcome = tradeFillFor(deal(), JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.commission_minor).toBe(-7)
  })

  /**
   * **The rule in the brief is wrong, and this is the counter-example.** 0.15 lot at seven dollars a lot
   * is 1.05; the broker charged 1.13. Nothing in this codebase may hold a per-lot rate.
   */
  it('reads 1.13 on a 0.15-lot deal, not the 1.05 a per-lot rule predicts', () => {
    const outcome = tradeFillFor(
      deal({ ticket: 'DEAL:342074340', order: 385816903, position_id: 385816903, price_scaled: 417353, volume_lots_hundredths: 15, commission_minor: -113, broker_time_unix: 1791297973 }),
      JOURNAL,
      MEASURED,
      NOTHING_TAKEN,
    )
    expect(outcome.ok && outcome.fill.commission_minor).toBe(-113)
    expect(outcome.ok && outcome.fill.seed.volume_lots_hundredths).toBe(15)
  })

  it('reads a SELL opening as a short position', () => {
    const outcome = tradeFillFor(deal({ deal_type: 'SELL' }), JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.seed.direction).toBe('SHORT')
  })

  it('carries a swap when there is one', () => {
    const outcome = tradeFillFor(deal({ swap_minor: -34 }), JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.swap_minor).toBe(-34)
  })

  it('seeds no stop and no target, because a deal carries neither', () => {
    const outcome = tradeFillFor(deal(), JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome.ok && Object.keys(outcome.fill.seed).sort()).toEqual([
      'direction',
      'entry_price_scaled',
      'symbol',
      'volume_lots_hundredths',
    ])
  })
})

describe('the clock, and what a fill does without one', () => {
  it('offers the fill with no instant when the broker clock could not be measured', () => {
    const outcome = tradeFillFor(deal(), JOURNAL, UNMEASURED, NOTHING_TAKEN)
    expect(outcome.ok).toBe(true)
    expect(outcome.ok && outcome.fill.occurred_at).toBeNull()
  })

  /**
   * The raw stamp is stored **either way**, which is the point of keeping it verbatim: an unmeasurable
   * clock loses the derived instant and nothing else, so the day the derivation is fixed the evidence is
   * still there (§5).
   */
  it('still stores the broker stamp verbatim when the clock is unmeasurable', () => {
    const outcome = tradeFillFor(deal(), JOURNAL, UNMEASURED, NOTHING_TAKEN)
    expect(outcome.ok && outcome.fill.broker_time).toBe('2026-10-06T11:35:33')
  })

  it('moves the instant with the measured offset, and nothing else about the fill', () => {
    inTehran(() => {
      const summer = tradeFillFor(deal(), JOURNAL, MEASURED, NOTHING_TAKEN)
      const winter = tradeFillFor(deal(), JOURNAL, { state: 'measured', offset_minutes: 120 }, NOTHING_TAKEN)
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
      JOURNAL,
      MEASURED,
      NOTHING_TAKEN,
    )
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'unknown-symbol', symbol: 'US30' } })
  })

  it('does not fall back to the only row it has', () => {
    const outcome = tradeFillFor(deal({ symbol: 'XAUUSD.m' }), JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'unknown-symbol', symbol: 'XAUUSD.m' } })
  })

  it('refuses a scale the two systems disagree about, naming both', () => {
    const outcome = tradeFillFor(deal({ price_scale: 10000 }), JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({
      ok: false,
      refusal: { reason: 'scale-mismatch', symbol: 'XAUUSD', terminalScale: 10000, journalScale: 100 },
    })
  })

  it.each(['OUT', 'OUT_BY', 'INOUT'] as const)('refuses a %s deal by the word the broker used', (entry) => {
    const outcome = tradeFillFor(deal({ entry }), JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'not-an-opening-deal', entry } })
  })

  it('refuses the closing half of his own position', () => {
    const outcome = tradeFillFor(
      deal({ ticket: 'DEAL:342001982', deal_type: 'SELL', entry: 'OUT', price_scaled: 415200, profit_minor: 526 }),
      JOURNAL,
      MEASURED,
      NOTHING_TAKEN,
    )
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'not-an-opening-deal', entry: 'OUT' } })
  })

  it('refuses a fee rather than dropping the money, naming the figure', () => {
    const outcome = tradeFillFor(deal({ fee_minor: -25 }), JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'fee-charged', fee_minor: -25 } })
  })

  it('refuses a ticket a live trade already holds, naming it', () => {
    const outcome = tradeFillFor(deal(), JOURNAL, MEASURED, ['DEAL:341997839'])
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'ticket-taken', ticket: 'DEAL:341997839' } })
  })

  it('does not refuse a ticket held in some other namespace', () => {
    // A `#plan` filled from the same position holds POSITION:385735537, and should (D-235).
    expect(tradeFillFor(deal(), JOURNAL, MEASURED, ['POSITION:385735537']).ok).toBe(true)
  })

  /**
   * **Order matters, and this pins it.** A closing deal on an unknown instrument is refused as a
   * closing deal: what it *is* comes before what the journal knows about it, so the message is about
   * the thing he can act on. An empty journal would otherwise report US30's closing deal as a missing
   * instrument, which is true and useless.
   */
  it('refuses a closing deal on an unknown symbol as a closing deal', () => {
    const outcome = tradeFillFor(deal({ symbol: 'US30', price_scale: 10, entry: 'OUT' }), JOURNAL, MEASURED, NOTHING_TAKEN)
    expect(outcome).toEqual({ ok: false, refusal: { reason: 'not-an-opening-deal', entry: 'OUT' } })
  })
})
