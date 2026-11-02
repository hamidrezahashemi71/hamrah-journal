import { describe, expect, it } from 'vitest'

import { dayLimitCheck } from '../../shared/day-limit.ts'
import { balanceAtDayEnd, balanceAtDayStart, dayLoss, type DayLossInput } from './balance.ts'

/**
 * A day's realised result and the balance it started from (14, D-205). **Worked by hand**, from a $10,000.00 opening:
 *
 *   2026-09-15   +250.00                          → start of the 16th: 10,250.00
 *   2026-09-15   −100.00, written 00:20 on the 16th (the New York close, filed under the 15th — the date banner)
 *                                                  → start of the 16th: 10,150.00
 *   2026-09-16   −300.00, −75.50                  → net of the 16th: −375.50
 *   2026-09-17   +40.00  (a card filed ahead)      → not before the 16th, not on it: counted in neither
 *
 * So the 16th starts at 1,015,000 and nets −37,550 — and its start is **not** today's live balance (977,450 + 4,000).
 */
const OPENING = 1_000_000

function result(id: string, day: string, occurredAt: string, profit: number, loss: number): DayLossInput {
  return {
    id, kind: 'RESULT', day, occurred_at: occurredAt, profit_minor: profit, loss_minor: loss,
    commission_minor: null, swap_minor: null, amount_minor: null, sort_index: 0,
  }
}

const RESULTS: DayLossInput[] = [
  result('a', '2026-09-15', '2026-09-15T14:00:00+03:30', 25_000, 0),
  result('b', '2026-09-15', '2026-09-16T00:20:00+03:30', 0, 10_000),
  result('c', '2026-09-16', '2026-09-16T11:00:00+03:30', 0, 30_000),
  result('d', '2026-09-16', '2026-09-16T15:00:00+03:30', 0, 7_550),
  result('e', '2026-09-17', '2026-09-17T09:00:00+03:30', 4_000, 0),
]

describe('dayLoss', () => {
  it('nets the day by where each card is filed, and starts it from everything filed before', () => {
    expect(dayLoss(OPENING, RESULTS, '2026-09-16')).toEqual({
      day_net_minor: -37_550,
      balance_at_day_start_minor: 1_015_000,
    })
  })

  it('files a result by its day, not its instant — the after-midnight close belongs to the day before', () => {
    expect(dayLoss(OPENING, RESULTS, '2026-09-15')).toEqual({
      day_net_minor: 15_000,
      balance_at_day_start_minor: OPENING,
    })
  })

  it('is flat, from the opening balance, on a day with nothing before it and nothing on it', () => {
    expect(dayLoss(OPENING, RESULTS, '2026-09-01')).toEqual({ day_net_minor: 0, balance_at_day_start_minor: OPENING })
  })

  it('starts a later day from every day before it, whatever order the cards arrive in', () => {
    expect(dayLoss(OPENING, [...RESULTS].reverse(), '2026-09-18')).toEqual({
      day_net_minor: 0,
      balance_at_day_start_minor: 981_450,
    })
  })

  /**
   * **R-b reaches the day's loss** (D-312, 23B-1c): an entry commission left the account on the day its trade is
   * filed under, and the function that prices it for the balance prices it here. 9-16 nets −375.50 less 0.37.
   */
  it('charges a trade’s own costs to the day it is filed under, and to every later day’s start', () => {
    const entry: DayLossInput = {
      id: 't', kind: 'TRADE', day: '2026-09-16', occurred_at: '2026-09-16T10:58:00+03:30', profit_minor: null,
      loss_minor: null, commission_minor: -37, swap_minor: 0, amount_minor: null, sort_index: 0,
    }
    expect(dayLoss(OPENING, [...RESULTS, entry], '2026-09-16')).toEqual({
      day_net_minor: -37_587,
      balance_at_day_start_minor: 1_015_000,
    })
    expect(dayLoss(OPENING, [...RESULTS, entry], '2026-09-18').balance_at_day_start_minor).toBe(981_413)
  })
})

/**
 * **D-340, binding: a deposit or a withdrawal moves the BALANCE and never the day's P/L** (owner's ruling; 23B-3 built the
 * split, 23B-4 the kind). Each card below is a real `#balance` card, priced by the registry through the **production**
 * `dayLoss` — no stand-in and no seam: its amount is in `balanceTerms` and nothing is in `pnlTerms`.
 *
 * Red-proof (23B-4): `#balance` given `pnlTerms` equal to its `balanceTerms` turns the first three cases red.
 */
function deposit(id: string, day: string, amount: number): DayLossInput {
  return {
    id, kind: 'BALANCE', day, occurred_at: `${day}T12:00:00+03:30`, profit_minor: null, loss_minor: null,
    commission_minor: null, swap_minor: null, amount_minor: amount, sort_index: 0,
  }
}
const WITH_DEPOSITS = dayLoss

describe('dayLoss and a balance operation (D-340)', () => {
  it('leaves the day’s net untouched by a deposit made that day', () => {
    expect(WITH_DEPOSITS(OPENING, [...RESULTS, deposit('deposit-1', '2026-09-16', 500_000)], '2026-09-16')).toEqual({
      day_net_minor: -37_550,
      balance_at_day_start_minor: 1_015_000,
    })
  })

  it('leaves the day’s net untouched by a withdrawal made that day — a withdrawal is not a loss', () => {
    expect(WITH_DEPOSITS(OPENING, [...RESULTS, deposit('deposit-w', '2026-09-16', -500_000)], '2026-09-16').day_net_minor).toBe(-37_550)
  })

  /** The daily-loss % on the 16th: 375.50 of 10,150.00 is 3.70%, with or without that day's deposit. */
  it('leaves the daily-loss % untouched by a deposit made that day', () => {
    const plain = dayLoss(OPENING, RESULTS, '2026-09-16')
    const deposited = WITH_DEPOSITS(OPENING, [...RESULTS, deposit('deposit-1', '2026-09-16', 500_000)], '2026-09-16')
    const verdict = (loss: { day_net_minor: number; balance_at_day_start_minor: number }) =>
      dayLimitCheck(loss.day_net_minor, loss.balance_at_day_start_minor, 300)
    expect(verdict(deposited)).toEqual(verdict(plain))
    expect(verdict(plain)).not.toBeNull()
  })

  /** Owner's ruling, 2026-10-08: the denominator is the balance the day began with — an earlier deposit is in it. */
  it('raises a later day’s start balance by a deposit made the day before', () => {
    expect(WITH_DEPOSITS(OPENING, [...RESULTS, deposit('deposit-1', '2026-09-15', 500_000)], '2026-09-16')).toEqual({
      day_net_minor: -37_550,
      balance_at_day_start_minor: 1_515_000,
    })
  })
})

/** The past-day denominator (owner's ruling, 23B-3) is `dayLoss`'s own start figure, so the two never part. */
describe('balanceAtDayStart', () => {
  it('is the balance the day began with — not the balance after it, and not today’s', () => {
    expect(balanceAtDayStart(OPENING, RESULTS, '2026-09-16')).toBe(1_015_000)
    expect(balanceAtDayStart(OPENING, RESULTS, '2026-09-15')).toBe(OPENING)
  })
})

/** The equity curve's balance (STATS-1A, D-895): the day's own cards in, a deposit too — and the next day's start. */
describe('balanceAtDayEnd', () => {
  it('is the balance the day closed on, by where each card is filed — deposits included, a later day not', () => {
    const cards = [...RESULTS, deposit('deposit-1', '2026-09-16', 500_000)]
    expect(balanceAtDayEnd(OPENING, cards, '2026-09-16')).toBe(1_015_000 - 37_550 + 500_000)
    expect(balanceAtDayEnd(OPENING, cards, '2026-09-16')).toBe(balanceAtDayStart(OPENING, cards, '2026-09-17'))
    expect(balanceAtDayEnd(OPENING, [], '2026-09-16')).toBe(OPENING)
  })
})
