import { describe, expect, it } from 'vitest'

import { dayBasis, dayFigures } from './day-figures.ts'
import { evaluate } from './evaluate.ts'
import type { Fired } from './facts.ts'
import { DAY_START, deal, facts, firedFrom, NOON, position } from './test-facts.ts'

/**
 * **R1 and R2 — the daily loss** (5L-A, spec §3 L-A). Every figure is worked by hand against `test-facts.ts`' account:
 * 10,000.00 at broker-day start, limit 2% = 200.00, so 50% is 100.00, 75% is 150.00.
 *
 * The day used throughout: one trade closed at −90.00 with 0.70 commission, and one still open whose entry cost 0.30.
 *
 *   realized = −90.00 − 0.70 − 0.30 = −91.00      balance now = 10,000.00 − 91.00 = 9,909.00
 *
 * Red-proofs, each against this file alone: dropping the floating half of `day_pnl_minor`; dropping `deposits_minor`
 * from the day-start balance; dropping commission from `dealMoneyMinor`; firing every step reached instead of the
 * highest; R2 comparing with `>=` on a stale limit — each turned a case below red.
 */
const lostTrade = () => deal({ entry: 'OUT', profit_minor: -9_000, commission_minor: -70 })
const openTrade = () => deal({ entry: 'IN', commission_minor: -30 })
const theDay = (floating_minor: number, more: Parameters<typeof facts>[0] = {}) =>
  facts({ deals: [lostTrade(), openTrade()], positions: [position()], floating_minor, ...more })

const r1 = (seen: ReturnType<typeof facts>, fired = firedFrom([])) => evaluate(seen, fired).alerts.filter((alert) => alert.rule === 'R1')

describe('the day figures', () => {
  it('count commission and swap in the realized half, and the open positions in the floating half', () => {
    const swapped = deal({ entry: 'OUT', profit_minor: 2_000, swap_minor: -15, fee_minor: -5 })
    expect(dayFigures(facts({ deals: [lostTrade(), openTrade(), swapped], floating_minor: -400 }))).toMatchObject({
      realized_minor: -9_100 + 1_980, // −91.00, and +20.00 less 0.15 swap and 0.05 fee
      floating_minor: -400,
      day_pnl_minor: -7_520,
      balance_at_day_start_minor: 1_000_000,
      deposits_minor: 0,
    })
  })

  it('say nothing when today’s deals were not read', () => {
    expect(dayFigures(facts({ today: 'unread' }))).toBeNull()
  })
})

/**
 * **An account first funded today** (TERM-1 item 00, D-829) — his live case of 2026-10-30: Alpari 53238766 funded with
 * 25,000.00 at 13:30 broker, a plan sized at 16:49. The deposit is one of today's balance rows, so the derivation is
 * 25,000.00 − 0 − 25,000.00 = 0 — and every limit was a percentage of 0.
 */
describe('the day figures of an account first funded today', () => {
  const OPENING = 2_500_000
  const fundedToday = (more: Parameters<typeof facts>[0] = {}) => facts({
    sod_minor: 0, deposits_minor: OPENING, initial_minor: OPENING, opened_today: true,
    deposit_at: DAY_START + 13 * 3600 + 30 * 60, now: DAY_START + 16 * 3600 + 49 * 60, ...more,
  })

  it('are judged from the opening balance, never from 0, and the funding is not a deposit of today', () => {
    expect(dayFigures(fundedToday())).toMatchObject({ balance_at_day_start_minor: OPENING, basis: 'opening', deposits_minor: 0 })
  })

  it('take MetaTrader’s own opening deposit when the account names no initial balance', () => {
    expect(dayFigures(fundedToday({ initial_minor: 0 }))).toMatchObject({ balance_at_day_start_minor: OPENING, basis: 'opening' })
  })

  it('do not count a deposit after the day’s first deal as the opening', () => {
    const seen = fundedToday({ initial_minor: 0, deals: [deal({ entry: 'OUT', profit_minor: -9_000, broker_time_unix: DAY_START + 16 * 3600 })] })
    const today = seen.today === null ? null : { ...seen.today, balanceDeals: [...seen.today.balanceDeals, { ticket: 'DEAL:400000002', broker_time_unix: NOON + 6 * 3600, amount_minor: 500_000 }] }
    const balance_minor = seen.account.balance_minor + 500_000
    expect(dayFigures({ ...seen, today, account: { balance_minor, equity_minor: balance_minor } }))
      .toMatchObject({ balance_at_day_start_minor: OPENING, deposits_minor: 500_000, basis: 'opening' })
  })

  it('size R1’s limit from it: 2% of 25,000.00 is 500.00, not 0.00', () => {
    expect(r1(fundedToday({ floating_minor: -25_000 }))).toMatchObject([{ step: 50, measured: { limit_minor: 50_000, balance_at_day_start_minor: OPENING } }])
  })

  it('say nothing — «نامعلوم» — on an old account the derivation leaves at 0: a row was not read, and nothing is guessed', () => {
    expect(dayFigures(facts({ sod_minor: 0, deposits_minor: OPENING, initial_minor: OPENING }))).toBeNull()
  })

  it('say nothing when his initial balance and MetaTrader’s funding disagree: neither is preferred', () => {
    expect(dayFigures(fundedToday({ initial_minor: 1_000_000 }))).toBeNull()
  })

  it('say nothing when the derivation is below 0: a row was not read', () => {
    const seen = fundedToday()
    expect(dayFigures({ ...seen, account: { balance_minor: OPENING - 100, equity_minor: OPENING - 100 } })).toBeNull()
  })

  it('are back to the derivation once the day began with money in it', () => {
    expect(dayFigures(facts())).toMatchObject({ balance_at_day_start_minor: 1_000_000, basis: 'day-start' })
  })
})

/**
 * **A residue on a first-funded day is never its start** (HOTFIX-BASIS-1, D-1007) — 53270668 on 2026-11-16, funded with
 * 10,000.00, read at 18:04:22 with a balance of 9,980.16 and the day's deals realizing −24.76:
 *
 *   derived = 9,980.16 − (−24.76) − 10,000.00 = +4.92     R1's 2 % of it: 0.10, so −24.76 "reached the limit"
 *
 * Two routes give the same figure: (a) the balance holds a +4.92 close MetaTrader's history does not yet hold — the 16th;
 * (b) the deals hold a −4.92 close the balance read before them does not, its position still floating in the snapshot.
 * Either way the read does not answer for the balance, so neither the start nor the day's P/L can be taken from it.
 * Red-proof, against this file alone: `dayBasis` without the first-funded test — both read `day-start` 492.
 */
describe('a residue on an account first funded today', () => {
  const FUNDED = 1_000_000
  const losses = () => [deal({ entry: 'OUT', profit_minor: -2_400, commission_minor: -76, broker_time_unix: DAY_START + 16 * 3600 })]
  const funded = (more: Parameters<typeof facts>[0]) => facts({
    sod_minor: 0, deposits_minor: FUNDED, initial_minor: FUNDED, opened_today: true, deposit_at: DAY_START + 9 * 3600, now: DAY_START + 16 * 3600 + 34 * 60, ...more,
  })
  const atBalance = (seen: ReturnType<typeof facts>, balance_minor: number, floating_minor = 0) => ({ ...seen, account: { balance_minor, equity_minor: balance_minor + floating_minor } })

  it('(a) a close in the balance and not yet in the deals: unknown, and R1 says nothing', () => {
    const seen = atBalance(funded({ deals: losses() }), 998_016) // 9,980.16: the −24.76 and a +4.92 close the deals lack
    expect(dayBasis(seen)).toEqual({ from: 'unknown' })
    expect(dayFigures(seen)).toBeNull()
    expect(r1(seen)).toEqual([])
  })

  it('(b) a losing close in the deals and not yet in the balance: unknown, and R1 says nothing', () => {
    // −19.84 closed before, and the −4.92 close the balance (9,980.16 = 10,000.00 − 19.84) does not hold yet: still floating.
    const before = deal({ entry: 'OUT', profit_minor: -1_908, commission_minor: -76, broker_time_unix: DAY_START + 16 * 3600 })
    const closed = deal({ entry: 'OUT', profit_minor: -492, broker_time_unix: DAY_START + 16 * 3600 + 33 * 60 })
    const seen = atBalance(funded({ deals: [before, closed], positions: [position()] }), 998_016, -492)
    expect(dayBasis(seen)).toEqual({ from: 'unknown' })
    expect(dayFigures(seen)).toBeNull()
    expect(r1(seen)).toEqual([])
  })

  it('still judges an exact derivation of 0 from the opening, so the day is judged once the read catches up', () => {
    expect(dayBasis(funded({ deals: losses() }))).toEqual({ from: 'opening', minor: FUNDED })
  })
})

/**
 * **The last line: a start below a tenth of his initial balance is unknown** (his ruling 2026-11-17, D-1007) — never a
 * base for a limit. Integer arithmetic only; no bound when the account names no initial balance.
 * Red-proof, against this file alone: `dayBasis` without the bound — 999.99 of 10,000.00 read `day-start`.
 */
describe('a day start below the floor', () => {
  it('is unknown one cent under 10 % of the initial balance, and a start at exactly 10 % stands', () => {
    expect(dayBasis(facts({ sod_minor: 99_999, initial_minor: 1_000_000 }))).toEqual({ from: 'unknown' })
    expect(dayBasis(facts({ sod_minor: 100_000, initial_minor: 1_000_000 }))).toEqual({ from: 'day-start', minor: 100_000 })
  })

  it('has no bound when the account names no initial balance', () => {
    expect(dayBasis(facts({ sod_minor: 492, initial_minor: 0 }))).toEqual({ from: 'day-start', minor: 492 })
  })
})

describe('R1 — the day’s loss against the daily limit', () => {
  it('is silent one cent short of half the limit', () => {
    expect(r1(theDay(-899))).toEqual([]) // −91.00 − 8.99 = −99.99
  })

  it('fires level 1 at 50%: realized −91.00 and floating −9.00 is −100.00 of a 200.00 limit', () => {
    expect(r1(theDay(-900))).toEqual([{
      rule: 'R1', level: 1, subject: '', step: 50,
      measured: {
        day_pnl_minor: -10_000, realized_minor: -9_100, floating_minor: -900, limit_minor: 20_000, balance_at_day_start_minor: 1_000_000,
        deals_until_unix: NOON - 3600,
      },
    }])
  })

  it('fires level 2 at 75% and level 3 at 100%', () => {
    expect(r1(theDay(-5_900))).toMatchObject([{ step: 75, level: 2 }])
    expect(r1(theDay(-10_900))).toMatchObject([{ step: 100, level: 3 }])
  })

  it('fires the highest step reached alone when the loss jumps straight to the limit', () => {
    expect(r1(theDay(-30_000)).map((alert) => alert.step)).toEqual([100])
  })

  it('does not fire a step twice, nor a lower one after a higher one when the loss comes back', () => {
    const at75 = r1(theDay(-5_900))
    expect(r1(theDay(-5_900), firedFrom(at75))).toEqual([])
    expect(r1(theDay(-900), firedFrom(at75))).toEqual([])
    expect(r1(theDay(-10_900), firedFrom(at75))).toMatchObject([{ step: 100 }])
  })

  /** 5,000.00 paid in today: the balance is 14,909.00, and the day still began at 10,000.00 and is still down 100.00. */
  it('does not count a deposit as profit, nor size the limit by it (D-340)', () => {
    expect(r1(theDay(-900, { deposits_minor: 500_000 }))).toMatchObject([
      { step: 50, measured: { day_pnl_minor: -10_000, limit_minor: 20_000, balance_at_day_start_minor: 1_000_000 } },
    ])
  })

  it('is off with no daily limit on the account, and unavailable when today’s deals were not read', () => {
    expect(r1(theDay(-30_000, { limits: { daily_loss_max_bp: null } }))).toEqual([])
    const unread = evaluate(facts({ today: 'unread', floating_minor: -30_000 }), [])
    expect(unread.alerts.filter((alert) => alert.rule === 'R1')).toEqual([])
    expect(unread.unavailable).toContain('R1')
  })

  it('is silent on a winning day', () => {
    expect(r1(facts({ deals: [deal({ entry: 'OUT', profit_minor: 50_000 })] }))).toEqual([])
  })
})

describe('R2 — a position opened after the limit was reached', () => {
  const limitAt = NOON - 1_800
  /** R1's 100% alert: the newest deal its read held was stamped `limitAt`; the alert's own time is the host's. */
  const reachedAt = (alertTime: number): Fired[] =>
    [{ rule: 'R1', subject: '', step: 100, broker_time_unix: alertTime, measured: { deals_until_unix: limitAt } }]
  const reached = reachedAt(limitAt)
  const r2 = (seen: ReturnType<typeof facts>, fired = reached) => evaluate(seen, fired).alerts.filter((alert) => alert.rule === 'R2')

  it('fires level 3 for a position opened a minute after R1’s 100% alert', () => {
    const opened = deal({ entry: 'IN', position_id: 386_900_001, broker_time_unix: limitAt + 60, volume_lots_hundredths: 10 })
    expect(r2(facts({ deals: [opened] }))).toEqual([{
      rule: 'R2', level: 3, subject: 'POSITION:386900001', step: 0,
      measured: { symbol: 'XAUUSD', volume_lots_hundredths: 10 },
    }])
  })

  /** The alert's time is the host's clock placed by an offset, up to a minute off the broker's: slow, then fast. */
  it('judges "after" by the broker’s clock on both sides, never by the alert’s host-derived time', () => {
    const before = deal({ entry: 'IN', position_id: 386_900_003, broker_time_unix: limitAt - 20 })
    const after = deal({ entry: 'IN', position_id: 386_900_004, broker_time_unix: limitAt + 20 })
    for (const alertTime of [limitAt - 45, limitAt + 50]) {
      expect(r2(facts({ deals: [before, after] }), reachedAt(alertTime)).map((alert) => alert.subject)).toEqual(['POSITION:386900004'])
    }
  })

  it('records with R1’s alert the stamp of the newest deal it saw — the day’s start when it saw none', () => {
    expect(r1(theDay(-10_900))).toMatchObject([{ step: 100, measured: { deals_until_unix: NOON - 3600 } }])
    expect(r1(facts({ floating_minor: -30_000 }))).toMatchObject([{ step: 100, measured: { deals_until_unix: DAY_START } }])
  })

  /** A 100% alert stored before the stamp existed: its own time is all there is, for the rest of that one day. */
  it('falls back to the alert’s own time for a limit alert stored without the stamp', () => {
    const opened = deal({ entry: 'IN', position_id: 386_900_005, broker_time_unix: limitAt + 60 })
    expect(r2(facts({ deals: [opened] }), [{ rule: 'R1', subject: '', step: 100, broker_time_unix: limitAt }])).toMatchObject([{ subject: 'POSITION:386900005' }])
  })

  it('is silent for one opened before the limit, or in its very second', () => {
    expect(r2(facts({ deals: [deal({ entry: 'IN', broker_time_unix: limitAt - 1 }), deal({ entry: 'IN', broker_time_unix: limitAt })] }))).toEqual([])
  })

  it('is silent while only 50% or 75% has fired, and fires once per position', () => {
    const opened = deal({ entry: 'IN', position_id: 386_900_002, broker_time_unix: limitAt + 60 })
    expect(r2(facts({ deals: [opened] }), [{ rule: 'R1', subject: '', step: 75, broker_time_unix: limitAt, measured: { deals_until_unix: limitAt } }])).toEqual([])
    const first = r2(facts({ deals: [opened] }))
    expect(r2(facts({ deals: [opened] }), [...reached, ...firedFrom(first)])).toEqual([])
  })
})
