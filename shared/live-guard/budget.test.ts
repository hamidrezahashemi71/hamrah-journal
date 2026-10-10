import { describe, expect, it } from 'vitest'

import { initialRiskMinor } from '../trade-outcome.ts'
import { dayBudget, exitCostMinor, roomMinor, startedInDrawdown } from './budget.ts'
import { dayFigures } from './day-figures.ts'
import { DAY_START, deal, facts, GOLD, NOON, position } from './test-facts.ts'

/**
 * **The daily risk budget's figures** (5L-B1; Addendum B v0.3 §4 and the part-1 cases of its §9). Worked by hand on
 * the addendum's own account:
 *
 *   balance at broker-day start 100,000.00     budget 2% → 2,000.00     profit lock +2% → 2,000.00, keeps +1% → 1,000.00
 *   XAUUSD: 100.00 per 1.00 of price per 1.00 lot       risk = distance × lots × 100.00
 *
 * The addendum's table, with what each row is here (WC = risk used, R = room):
 *
 *   1  leg 1, 1.00 lot, stop 10.00 below         10.00 × 1.00 × 100 = 1,000.00      WC 1,000.00   R 1,000.00
 *   2  leg 1's stop to its entry                                                    WC     0.00   R 2,000.00
 *   3  leg 2, 0.62 lot, stop 8.00 below           8.00 × 0.62 × 100 =   496.00      WC   496.00   R 1,504.00
 *      (the table prints 500 / 1,500: that is the risk ALLOWED; 0.625 lot floors to 0.62, which risks 496.00)
 *   4  leg 2's stop to its entry, leg 1's 5.00 in profit (counts 0, never −500)     WC     0.00   R 2,000.00
 *   5  leg 3, 0.50 lot, stop 5.00 below           5.00 × 0.50 × 100 =   250.00      WC   250.00   R 1,750.00
 *   —  instead of 2: leg 1 stopped out, −1,000.00 realized                          WC 1,000.00   R 1,000.00
 *
 * Exit cost (v0.3): a leg that paid 7.00 to open costs 7.00 to close, so a break-even leg is 7.00 of risk, not 0.
 *
 * Red-proofs, each run against this file alone (ten): a stop beyond the entry counted as negative risk; exit cost left
 * out; exit cost not scaled to the volume still open; exit cost rounded down; a stopless position counted as 0; a
 * missing opening deal counted as 0; a realized profit letting the risk used go below the open risk; the halving read
 * from the equity now instead of the day start; the budget not halved at all; swap left out of what the stops secure
 * — each turned a case below red.
 */
const SOD = 10_000_000
const ADDENDUM = { budget_bp: 200, lock_trigger_bp: 200, lock_level_bp: 100 }

/** A leg and the deal that opened it today, so its exit cost is known. `commission_minor` is what opening it paid. */
function leg(number: number, at: Parameters<typeof position>[0], commission_minor = 0, opened_hundredths = at?.volume_lots_hundredths ?? 5) {
  return {
    position: position({ ticket: `POSITION:${String(number)}`, ...at }),
    opening: deal({ entry: 'IN', position_id: number, volume_lots_hundredths: opened_hundredths, commission_minor }),
  }
}

function budgetOf(legs: readonly ReturnType<typeof leg>[], more: Parameters<typeof facts>[0] = {}) {
  const seen = facts({
    sod_minor: SOD, positions: legs.map((one) => one.position), ...more,
    deals: [...legs.map((one) => one.opening), ...(more.deals ?? [])],
    settings: { ...ADDENDUM, ...more.settings },
  })
  const budget = dayBudget(seen, dayFigures(seen))
  if (budget === null) throw new Error('the budget was not computed')
  return budget
}

const usedOf = (budget: ReturnType<typeof budgetOf>) => (budget.used.state === 'known' ? budget.used.used_minor : budget.used.reason)

const leg1 = (stop_scaled: number) => leg(1, { volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled })
const leg2 = (stop_scaled: number) => leg(2, { volume_lots_hundredths: 62, entry_scaled: 417_000, stop_scaled })
const leg3 = leg(3, { volume_lots_hundredths: 50, entry_scaled: 419_000, stop_scaled: 418_500 })

describe('the addendum’s worked example, row by row', () => {
  it('starts the day with the whole budget: B = 2% of 100,000.00 = 2,000.00, nothing used', () => {
    const budget = budgetOf([])
    expect(budget).toMatchObject({ balance_at_day_start_minor: SOD, budget_minor: 200_000, halved: false, realized_loss_minor: 0 })
    expect(budget.used).toEqual({ state: 'known', open_risk_minor: 0, used_minor: 0 })
    expect(roomMinor(budget)).toBe(200_000)
  })

  it('row 1 — leg 1 at 1.00 lot with a 10.00 stop uses 1,000.00 and leaves 1,000.00', () => {
    const budget = budgetOf([leg1(414_000)])
    expect(usedOf(budget)).toBe(100_000)
    expect(roomMinor(budget)).toBe(100_000)
  })

  it('row 2 — its stop moved to the entry uses nothing', () => {
    expect(roomMinor(budgetOf([leg1(415_000)]))).toBe(200_000)
  })

  it('row 3 — leg 2 at 0.62 lot with an 8.00 stop uses 496.00 and leaves 1,504.00', () => {
    const budget = budgetOf([leg1(415_000), leg2(416_200)])
    expect(usedOf(budget)).toBe(49_600)
    expect(roomMinor(budget)).toBe(150_400)
  })

  /** Leg 1's stop is 5.00 beyond its entry: +500.00 locked. Were that −500.00 of risk, the budget would read 2,500.00. */
  it('row 4 — a stop locked in profit counts zero, never negative: nothing used, 2,000.00 left', () => {
    const budget = budgetOf([leg1(415_500), leg2(417_000)])
    expect(usedOf(budget)).toBe(0)
    expect(roomMinor(budget)).toBe(200_000)
  })

  it('row 5 — leg 3 at 0.50 lot with a 5.00 stop uses 250.00 and leaves 1,750.00', () => {
    const budget = budgetOf([leg1(415_500), leg2(417_000), leg3])
    expect(usedOf(budget)).toBe(25_000)
    expect(roomMinor(budget)).toBe(175_000)
  })

  it('the alternative — leg 1 stopped out at −1,000.00: the realized loss is used, and 1,000.00 is left', () => {
    const stopped = deal({ entry: 'OUT', position_id: 1, volume_lots_hundredths: 100, profit_minor: -100_000 })
    const budget = budgetOf([], { deals: [deal({ entry: 'IN', position_id: 1, volume_lots_hundredths: 100 }), stopped] })
    expect(budget.realized_loss_minor).toBe(100_000)
    expect(usedOf(budget)).toBe(100_000)
    expect(roomMinor(budget)).toBe(100_000)
  })
})

describe('what closing a position will cost', () => {
  it('is what its own opening deal paid, so a leg at break-even is not risk-free: 7.00', () => {
    const paid = leg(1, { volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled: 415_000 }, -700)
    expect(exitCostMinor(paid.position, [paid.opening])).toBe(700)
    expect(usedOf(budgetOf([paid]))).toBe(700 + 700) // the 7.00 it paid to open is today's realized loss; closing costs 7.00 more
  })

  /** A partial close: 0.15 lot opened for 1.05, 0.05 still open → 1.05 × 5 / 15 = 0.35. */
  it('is scaled to the volume still open after a partial close', () => {
    const cut = leg(1, { volume_lots_hundredths: 5 }, -105, 15)
    expect(exitCostMinor(cut.position, [cut.opening])).toBe(35)
  })

  /** 0.03 lot opened for 0.10, 0.01 still open: 10 × 1 / 3 = 3.33… → 0.04, never 0.03. */
  it('is rounded up: a worst case is never rounded in his favour', () => {
    const cut = leg(1, { volume_lots_hundredths: 1 }, -10, 3)
    expect(exitCostMinor(cut.position, [cut.opening])).toBe(4)
  })

  it('counts a fee the opening deal carried, and a rebate as no cost', () => {
    const fee = leg(1, {}, -50)
    expect(exitCostMinor(fee.position, [{ ...fee.opening, fee_minor: -20 }])).toBe(70)
    expect(exitCostMinor(fee.position, [{ ...fee.opening, commission_minor: 30 }])).toBe(0)
  })

  it('is unknown — never zero — when the opening deal is not in the read, or opened less than is open', () => {
    const lone = position({ ticket: 'POSITION:9' })
    expect(exitCostMinor(lone, [])).toBeNull()
    expect(exitCostMinor(lone, [deal({ entry: 'IN', position_id: 9, volume_lots_hundredths: 4 })])).toBeNull()
  })

  /** Held across the broker's midnight: its opening deal is yesterday's, handed on apart from today's figures. */
  it('is read from yesterday’s opening deal for a position held across midnight, which is in no figure of today’s', () => {
    const held = position({ ticket: 'POSITION:7', volume_lots_hundredths: 10, opened_broker_time_unix: DAY_START - 3_600 })
    const opened = deal({ entry: 'IN', position_id: 7, volume_lots_hundredths: 10, commission_minor: -70, broker_time_unix: DAY_START - 3_600 })
    const seen = facts({ sod_minor: SOD, positions: [held], openingsBefore: [opened], settings: ADDENDUM })
    const budget = dayBudget(seen, dayFigures(seen))
    expect(budget?.realized_loss_minor).toBe(0)
    expect(budget?.used).toEqual({ state: 'known', open_risk_minor: 10_000 + 70, used_minor: 10_070 })
  })
})

describe('the risk used, case by case (Addendum §9)', () => {
  it('reads the volume still open after a partial close: 0.15 lot cut to 0.05 with a 12.70 stop is 63.50', () => {
    const cut = leg(1, { volume_lots_hundredths: 5, entry_scaled: 416_073, stop_scaled: 414_803 }, 0, 15)
    expect(usedOf(budgetOf([cut]))).toBe(6_350)
  })

  it('adds a leg that was stopped out to the legs still open: 1,000.00 realized + 496.00 open', () => {
    const stopped = [deal({ entry: 'IN', position_id: 1, volume_lots_hundredths: 100 }), deal({ entry: 'OUT', position_id: 1, volume_lots_hundredths: 100, profit_minor: -100_000 })]
    const budget = budgetOf([leg2(416_200)], { deals: stopped })
    expect(usedOf(budget)).toBe(149_600)
    expect(roomMinor(budget)).toBe(50_400)
  })

  it('grows again when a stop is moved back from the entry toward a loss', () => {
    expect(roomMinor(budgetOf([leg1(415_000)]))).toBe(200_000)
    expect(roomMinor(budgetOf([leg1(414_700)]))).toBe(200_000 - 30_000)
  })

  /** A close of −40.00 with −0.35 commission and −0.12 swap, and its −0.35 opening: 40.82 lost. */
  it('holds commission and swap inside the realized loss', () => {
    const closed = [
      deal({ entry: 'IN', position_id: 1, commission_minor: -35 }),
      deal({ entry: 'OUT', position_id: 1, profit_minor: -4_000, commission_minor: -35, swap_minor: -12 }),
    ]
    expect(budgetOf([], { deals: closed }).realized_loss_minor).toBe(4_082)
  })

  it('never lets a realized profit buy risk: the day is up 300.00 and 1,000.00 of open risk is still 1,000.00 used', () => {
    const win = [deal({ entry: 'IN', position_id: 8 }), deal({ entry: 'OUT', position_id: 8, profit_minor: 30_000 })]
    const budget = budgetOf([leg1(414_000)], { deals: win })
    expect(budget.realized_loss_minor).toBe(0)
    expect(usedOf(budget)).toBe(100_000)
  })

  it('judges a short by the same rule, mirrored', () => {
    const short = leg(1, { direction: 'SHORT', volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled: 416_000 })
    const locked = leg(1, { direction: 'SHORT', volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled: 414_000 })
    expect(usedOf(budgetOf([short]))).toBe(100_000)
    expect(usedOf(budgetOf([locked]))).toBe(0)
  })

  it('does not move with a deposit: the balance the day started at is the same before and after one', () => {
    expect(budgetOf([], { deposits_minor: 500_000 })).toMatchObject({ balance_at_day_start_minor: SOD, budget_minor: 200_000 })
  })
})

describe('what is not known is never a number', () => {
  it('is unknown with a position that has no stop — the others are not summed past it', () => {
    const budget = budgetOf([leg1(414_000), leg(2, { stop_scaled: null })])
    expect(budget.used).toEqual({ state: 'unknown', reason: 'no-stop' })
    expect(budget.secured).toEqual({ state: 'unknown', reason: 'no-stop' })
    expect(roomMinor(budget)).toBeNull()
  })

  it('is unknown with a symbol the journal has no instrument for, and with a missing opening deal', () => {
    expect(budgetOf([leg(1, { symbol: 'US500' })]).used).toEqual({ state: 'unknown', reason: 'unpriced' })
    const orphan = facts({ sod_minor: SOD, positions: [position({ ticket: 'POSITION:5' })], settings: ADDENDUM })
    expect(dayBudget(orphan, dayFigures(orphan))?.used).toEqual({ state: 'unknown', reason: 'exit-cost' })
  })

  it('is not computed at all when today’s deals or the history were not read', () => {
    const blind = facts({ today: 'unread', settings: ADDENDUM })
    expect(dayBudget(blind, dayFigures(blind))).toBeNull()
    const noHistory = facts({ history: null, settings: ADDENDUM })
    expect(dayBudget(noHistory, dayFigures(noHistory))).toBeNull()
  })

  it('has no budget and no lock when he has set none, and still says what is used', () => {
    const budget = budgetOf([leg1(414_000)], { settings: { budget_bp: null, lock_trigger_bp: null, lock_level_bp: null } })
    expect(budget).toMatchObject({ budget_minor: null, lock: null })
    expect(usedOf(budget)).toBe(100_000)
    expect(roomMinor(budget)).toBeNull()
  })
})

describe('B10 — the budget halves when the day STARTED in drawdown', () => {
  /** Closed P/L peaked at +5,000.00 and stood at +1,500.00 at midnight: peak balance 103,500.00, 3% = 3,105.00 ≤ 3,500.00. */
  const drawnAtMidnight = { pnl_minor: 150_000, peak_pnl_minor: 500_000 }

  it('halves 2% to 1%: 1,000.00', () => {
    const budget = budgetOf([], { history: drawnAtMidnight })
    expect(budget).toMatchObject({ halved: true, budget_minor: 100_000 })
  })

  /** At midnight 3,000.00 below the peak of 103,000.00, whose 3% is 3,090.00: not in drawdown, and B is whole. */
  it('does not halve one cent short of the limit', () => {
    expect(budgetOf([], { history: { pnl_minor: 0, peak_pnl_minor: 300_000 } })).toMatchObject({ halved: false, budget_minor: 200_000 })
  })

  /** R8 switching on at noon — the equity 4,000.00 under water — changes nothing of today's: B was fixed at midnight. */
  it('does not move when the drawdown is reached during the day', () => {
    const calm = budgetOf([leg1(414_000)])
    const drawn = budgetOf([leg1(414_000)], { floating_minor: -400_000 })
    expect(drawn.budget_minor).toBe(calm.budget_minor)
    expect(drawn.halved).toBe(false)
  })

  it('is off with R8 switched off', () => {
    const seen = facts({ sod_minor: SOD, history: drawnAtMidnight, settings: { ...ADDENDUM, drawdown_max_bp: null } })
    expect(startedInDrawdown(seen, dayFigures(seen) as NonNullable<ReturnType<typeof dayFigures>>)).toBe(false)
  })
})

describe('what the stops secure for the day (the profit lock)', () => {
  it('has the lock’s two amounts: +2% is 2,000.00 and +1% is 1,000.00', () => {
    expect(budgetOf([]).lock).toEqual({ trigger_minor: 200_000, level_minor: 100_000 })
  })

  /** Realized +800.00; leg 1's stop 5.00 in profit locks +500.00, less 7.00 to close and −1.20 of swap. */
  it('is today’s realized plus each position at its stop, with its swap and its exit cost', () => {
    const win = [deal({ entry: 'IN', position_id: 8 }), deal({ entry: 'OUT', position_id: 8, profit_minor: 80_000 })]
    const held = leg(1, { volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled: 415_500, swap_minor: -120 }, -700)
    // realized = 800.00 − 7.00 (leg 1's opening) = 793.00;  at its stop = 500.00 − 1.20 − 7.00 = 491.80
    expect(budgetOf([held], { deals: win }).secured).toEqual({ state: 'known', secured_minor: 79_300 + 49_180 })
  })

  it('counts a stop still on the losing side as the loss it is', () => {
    expect(budgetOf([leg1(414_000)]).secured).toEqual({ state: 'known', secured_minor: -100_000 })
  })
})

describe('two risk measures, never interchanged (Addendum §3)', () => {
  /**
   * One trade, 1.00 lot at 4150.00: the stop when set was 4140.00 — 1,000.00 of recorded risk, which the card and its
   * R multiple keep for good — and it has since been moved to the entry. The budget reads the stop as it is now.
   */
  it('moving the stop changes the live open risk and leaves the card’s recorded risk as it was', () => {
    const card = { id: 'c1', kind: 'TRADE' as const, profit_minor: null, loss_minor: null, commission_minor: null, swap_minor: null, amount_minor: null, entry_price_scaled: 415_000, stop_price_scaled: 414_000, volume_lots_hundredths: 100 }
    expect(usedOf(budgetOf([leg1(414_000)]))).toBe(100_000)
    expect(usedOf(budgetOf([leg1(415_000)]))).toBe(0)
    expect(initialRiskMinor(card, GOLD)).toBe(100_000)
  })

  it('reads now, not the entry: the position’s own time plays no part', () => {
    const early = leg(1, { volume_lots_hundredths: 100, entry_scaled: 415_000, stop_scaled: 414_000, opened_broker_time_unix: NOON - 7_000 })
    expect(usedOf(budgetOf([early]))).toBe(100_000)
  })
})
