import { describe, expect, it } from 'vitest'

import { brokerDayOfUnix, brokerDayStart, brokerMidnight, brokerNowUnix } from '../broker-day.ts'
import { closedHistory, drawdownOf, dayFigures } from './day-figures.ts'
import { evaluate, GUARD_RULES } from './evaluate.ts'
import { RECORDING_RULE_IDS, RULE_IDS } from './facts.ts'
import { localMinuteOf, withinHours } from './r6-r7-openings.ts'
import { splitDay } from './split-day.ts'
import { DAY_START, deal, facts, firedFrom, NOON, position } from './test-facts.ts'

/**
 * **R5 – R8, the broker day, and the guard's memory** (5L-A, spec §3 L-A and its edge cases). Worked by hand against
 * `test-facts.ts`' account. Broker +03:00, Tehran +03:30, so his clock reads 30 minutes ahead of the broker's.
 *
 * Red-proofs, each against this file alone: R5 counting a winning close; R5's window open-ended; R6 at `>=`; R7 read
 * on the broker's clock; the closed peak starting below zero; a deposit counted as a new high; `splitDay` taking a
 * deal of yesterday's last second as today's; `evaluate` ignoring `fired` — each turned a case below red.
 */
const alertsOf = (rule: string, seen: ReturnType<typeof facts>, fired = firedFrom([])) =>
  evaluate(seen, fired).alerts.filter((alert) => alert.rule === rule)

describe('R5 — a new position soon after a losing close', () => {
  const lossAt = NOON - 3_600
  const loss = () => deal({ entry: 'OUT', position_id: 386_100_001, profit_minor: -4_000, commission_minor: -35, broker_time_unix: lossAt })
  const openedAfter = (seconds: number) => deal({ entry: 'IN', position_id: 386_100_002, broker_time_unix: lossAt + seconds })

  it('fires level 2 for a position opened 14 min 59 s after a loss, and at exactly 15 min', () => {
    expect(alertsOf('R5', facts({ deals: [loss(), openedAfter(899)] }))).toEqual([{
      rule: 'R5', level: 2, subject: 'POSITION:386100002', step: 0,
      measured: { symbol: 'XAUUSD', seconds_after_loss: 899, loss_minor: -4_035, window_minutes: 15 },
    }])
    expect(alertsOf('R5', facts({ deals: [loss(), openedAfter(900)] }))).toHaveLength(1)
  })

  it('is silent one second after the window closes', () => {
    expect(alertsOf('R5', facts({ deals: [loss(), openedAfter(901)] }))).toEqual([])
  })

  it('is silent after a winning close, and after one that only commission would not make a loss', () => {
    const win = deal({ entry: 'OUT', profit_minor: 4_000, commission_minor: -35, broker_time_unix: lossAt })
    expect(alertsOf('R5', facts({ deals: [win, openedAfter(60)] }))).toEqual([])
  })

  it('counts a close that only its commission made a loss', () => {
    const scratch = deal({ entry: 'OUT', profit_minor: 20, commission_minor: -35, broker_time_unix: lossAt })
    expect(alertsOf('R5', facts({ deals: [scratch, openedAfter(60)] }))).toMatchObject([{ measured: { loss_minor: -15 } }])
  })

  it('is silent for a position opened before the loss, and fires once per position', () => {
    expect(alertsOf('R5', facts({ deals: [loss(), openedAfter(-60)] }))).toEqual([])
    const seen = facts({ deals: [loss(), openedAfter(60)] })
    expect(alertsOf('R5', seen, firedFrom(alertsOf('R5', seen)))).toEqual([])
  })

  it('is off when he switches it off', () => {
    expect(alertsOf('R5', facts({ deals: [loss(), openedAfter(60)], settings: { revenge_minutes: null } }))).toEqual([])
  })

  /** A loss closed at broker 23:55 and a position opened at 00:05: ten minutes apart, on two broker days (D-388's gap). */
  describe('across the broker’s midnight', () => {
    const lateLoss = () => deal({ entry: 'OUT', position_id: 386_100_003, profit_minor: -4_000, broker_time_unix: DAY_START - 300 })
    const earlyOpening = () => deal({ entry: 'IN', position_id: 386_100_004, broker_time_unix: DAY_START + 300 })

    it('fires for a position opened ten minutes after a loss closed before midnight', () => {
      const split = splitDay({ deals: [earlyOpening(), lateLoss()], balance_deals: [] }, DAY_START)
      const seen = facts({ deals: [...split.today.deals], closingsBefore: [...split.today.closingsBefore], now: DAY_START + 600 })
      expect(alertsOf('R5', seen)).toEqual([{
        rule: 'R5', level: 2, subject: 'POSITION:386100004', step: 0,
        measured: { symbol: 'XAUUSD', seconds_after_loss: 600, loss_minor: -4_000, window_minutes: 15 },
      }])
    })

    it('keeps yesterday’s loss out of today’s figures: the day still starts at 10,000.00 with nothing lost', () => {
      const seen = facts({ deals: [earlyOpening()], closingsBefore: [lateLoss()] })
      expect(dayFigures(seen)).toMatchObject({ realized_minor: 0, day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000, closings: [] })
      expect(alertsOf('R1', seen)).toEqual([])
    })

    it('takes the later of a loss before midnight and one after it, and is silent past the window', () => {
      const todayLoss = deal({ entry: 'OUT', position_id: 386_100_005, profit_minor: -1_000, broker_time_unix: DAY_START + 120 })
      expect(alertsOf('R5', facts({ deals: [todayLoss, earlyOpening()], closingsBefore: [lateLoss()] })))
        .toMatchObject([{ measured: { seconds_after_loss: 180, loss_minor: -1_000 } }])
      const longBefore = deal({ entry: 'OUT', profit_minor: -4_000, broker_time_unix: DAY_START - 601 })
      expect(alertsOf('R5', facts({ deals: [earlyOpening()], closingsBefore: [longBefore] }))).toEqual([])
    })

    it('hands on only closings, and only those of the 24 hours before midnight', () => {
      const old = deal({ entry: 'OUT', profit_minor: -4_000, broker_time_unix: DAY_START - 86_401 })
      const edge = deal({ entry: 'OUT', profit_minor: -4_000, broker_time_unix: DAY_START - 86_400 })
      const openedYesterday = deal({ entry: 'IN', broker_time_unix: DAY_START - 60 })
      const split = splitDay({ deals: [openedYesterday, edge, old], balance_deals: [] }, DAY_START)
      expect(split.today.closingsBefore).toEqual([edge])
    })
  })
})

/**
 * R6 by the owner's ruling of 2026-10-21 (GREEN-2, Q2, D-662): **positions, never legs, and it fires AT the Nth** —
 * level 2 there, the trade that ends his day, and level 3 for each one past it. Before the ruling it fired at N + 1, at
 * level 1, and counted every opening deal, so each leg of a pyramid was a trade. Red-proofs, each against this file
 * alone: R6 at `>` (N + 1); every opening deal counted (legs as trades); an `unknown` leg counted — each turned a case
 * below red.
 */
describe('R6 — his last trade of the day and every one past it, off until he sets it', () => {
  const T0 = DAY_START + 9 * 3_600
  /** `count` trades one after another: each opened and closed before the next opens — no pyramid between them. */
  const trades = (count: number) => Array.from({ length: count }, (_none, index) => {
    const opened = deal({ entry: 'IN', broker_time_unix: T0 + index * 600 })
    return [opened, deal({ entry: 'OUT', position_id: opened.position_id, deal_type: 'SELL', broker_time_unix: T0 + index * 600 + 300 })]
  }).flat()

  it('is off by default', () => {
    expect(alertsOf('R6', facts({ deals: trades(40) }))).toEqual([])
  })

  it('is silent below the maximum, fires level 2 at it, level 3 on the trade past it, and each once', () => {
    const settings = { max_trades_per_day: 2 }
    expect(alertsOf('R6', facts({ deals: trades(1), settings }))).toEqual([])
    const second = alertsOf('R6', facts({ deals: trades(2), settings }))
    expect(second).toEqual([{ rule: 'R6', level: 2, subject: '', step: 2, measured: { trades: 2, max_trades_per_day: 2 } }])
    expect(alertsOf('R6', facts({ deals: trades(2), settings }), firedFrom(second))).toEqual([])
    const third = alertsOf('R6', facts({ deals: trades(3), settings }), firedFrom(second))
    expect(third).toEqual([{ rule: 'R6', level: 3, subject: '', step: 3, measured: { trades: 3, max_trades_per_day: 2 } }])
    expect(alertsOf('R6', facts({ deals: trades(4), settings }), firedFrom([...second, ...third]))).toMatchObject([{ level: 3, step: 4 }])
  })

  it('does not count a close as a trade', () => {
    const deals = [...trades(1), deal({ entry: 'OUT' }), deal({ entry: 'OUT_BY' })]
    expect(alertsOf('R6', facts({ deals, settings: { max_trades_per_day: 2 } }))).toEqual([])
  })

  /** Two legs of one pyramid — the add opened while leg 1 is still open, same symbol and side — are one trade (D-656). */
  it('counts a pyramid as one trade, however many legs it has', () => {
    const leg1 = deal({ entry: 'IN', broker_time_unix: T0 })
    const leg2 = deal({ entry: 'IN', broker_time_unix: T0 + 600 })
    const leg3 = deal({ entry: 'IN', broker_time_unix: T0 + 1_200 })
    const settings = { max_trades_per_day: 2 }
    expect(alertsOf('R6', facts({ deals: [leg1, leg2, leg3], settings }))).toEqual([])
    const after = deal({ entry: 'IN', deal_type: 'SELL', broker_time_unix: T0 + 1_800 })
    expect(alertsOf('R6', facts({ deals: [leg1, leg2, leg3, after], settings }))).toMatchObject([{ level: 2, measured: { trades: 2 } }])
  })

  it('does not count an add today to a pyramid opened yesterday — read from yesterday’s deals, or unknown for want of them', () => {
    const settings = { max_trades_per_day: 1 }
    const yesterday = deal({ entry: 'IN', broker_time_unix: DAY_START - 3_600 })
    const add = deal({ entry: 'IN', broker_time_unix: T0 })
    expect(alertsOf('R6', facts({ deals: [add], dealsBefore: [yesterday], settings }))).toEqual([])
    // Leg 1's opening is not in the read — it closes today, after the add — so the add's pyramid is `unknown`.
    const closesToday = deal({ entry: 'OUT', position_id: yesterday.position_id, deal_type: 'SELL', broker_time_unix: T0 + 600 })
    expect(alertsOf('R6', facts({ deals: [add, closesToday], settings }))).toEqual([])
  })
})

describe('R7 — a position opened outside his allowed hours, off until he sets them', () => {
  /** 09:00 to 21:00 on HIS clock. Broker 08:20 is his 08:50; broker 08:30 is his 09:00. */
  const settings = { allowed_from_minute: 540, allowed_to_minute: 1_260 }
  const openedAtBroker = (hour: number, minute: number) =>
    deal({ entry: 'IN', position_id: 386_200_001, broker_time_unix: DAY_START + hour * 3_600 + minute * 60 })

  it('is off by default', () => {
    expect(alertsOf('R7', facts({ deals: [openedAtBroker(3, 0)] }))).toEqual([])
  })

  it('fires level 1 at his 08:50 and is silent at his 09:00 — read on his clock, not the broker’s', () => {
    expect(alertsOf('R7', facts({ deals: [openedAtBroker(8, 20)], settings }))).toEqual([{
      rule: 'R7', level: 1, subject: 'POSITION:386200001', step: 0,
      measured: { symbol: 'XAUUSD', local_minute: 530, allowed_from_minute: 540, allowed_to_minute: 1_260 },
    }])
    expect(alertsOf('R7', facts({ deals: [openedAtBroker(8, 30)], settings }))).toEqual([])
  })

  it('treats the end as outside, and a window across midnight as one window', () => {
    expect(withinHours(1_259, 540, 1_260)).toBe(true)
    expect(withinHours(1_260, 540, 1_260)).toBe(false)
    // 22:00 to 02:00
    expect([1_320, 1_439, 0, 119].map((minute) => withinHours(minute, 1_320, 120))).toEqual([true, true, true, true])
    expect([120, 720, 1_319].map((minute) => withinHours(minute, 1_320, 120))).toEqual([false, false, false])
  })

  it('reads a broker time past his midnight as the small hours of his day', () => {
    // Broker 23:45 at +03:00 is his 00:15 at +03:30.
    expect(localMinuteOf(DAY_START + 23 * 3_600 + 45 * 60, 180, 210)).toBe(15)
  })
})

describe('R8 — drawdown from the closed-balance peak', () => {
  /** The closed P/L once stood at +500.00 and stands at +200.00: the peak balance is 10,300.00, and 3% of it 309.00. */
  const history = { pnl_minor: 20_000, peak_pnl_minor: 50_000 }

  it('is the peak balance less the equity: 10,300.00 − 9,991.00 = 309.00 fires level 2', () => {
    expect(alertsOf('R8', facts({ history, floating_minor: -900 }))).toEqual([{
      rule: 'R8', level: 2, subject: '', step: 0,
      measured: { peak_balance_minor: 1_030_000, equity_minor: 999_100, drawdown_minor: 30_900, drawdown_max_bp: 300 },
    }])
  })

  it('is silent one cent short, and fires once a broker day', () => {
    expect(alertsOf('R8', facts({ history, floating_minor: -899 }))).toEqual([])
    const seen = facts({ history, floating_minor: -900 })
    expect(alertsOf('R8', seen, firedFrom(alertsOf('R8', seen)))).toEqual([])
  })

  /** Today's closed +400.00 lifts the closed P/L to +600.00 — a new peak, so the equity is at its high. */
  it('lets today’s closed profit set a new peak', () => {
    const seen = facts({ history, deals: [deal({ entry: 'OUT', profit_minor: 40_000 })] })
    expect(drawdownOf(seen, dayFigures(seen))).toEqual({ peak_balance_minor: 1_040_000, drawdown_minor: 0, active: false })
  })

  /** 5,000.00 paid in: the equity is far above the old high, and he is still 309.00 below his closed-balance peak. */
  it('never takes a deposit for a recovery or a new high', () => {
    const seen = facts({ history, floating_minor: -900, deposits_minor: 500_000 })
    expect(drawdownOf(seen, dayFigures(seen))).toMatchObject({ peak_balance_minor: 1_530_000, drawdown_minor: 30_900 })
  })

  it('starts the peak at the balance he began with, so an account that only lost is in drawdown from there', () => {
    expect(closedHistory([deal({ entry: 'OUT', profit_minor: -40_000 })])).toEqual({ pnl_minor: -40_000, peak_pnl_minor: 0 })
  })

  it('is unavailable without the history, and off when he switches it off', () => {
    expect(evaluate(facts({ history: null, floating_minor: -90_000 }), []).unavailable).toEqual(['R8'])
    expect(alertsOf('R8', facts({ history, floating_minor: -90_000, settings: { drawdown_max_bp: null } }))).toEqual([])
  })
})

describe('the broker day', () => {
  it('begins at the broker’s midnight, read off the stamp with no offset', () => {
    expect(brokerMidnight('2026-10-12')).toBe(Date.UTC(2026, 9, 12) / 1000)
    expect(brokerDayOfUnix(DAY_START - 1)).toBe('2026-10-11')
    expect(brokerDayOfUnix(DAY_START)).toBe('2026-10-12')
    expect(brokerDayStart(NOON)).toBe(DAY_START)
    expect(brokerDayStart(DAY_START)).toBe(DAY_START)
  })

  /** His 03:20 on 10-12 is 23:50 UTC on 10-11 and 02:50 on the broker's clock at +03:00 — already the broker's 10-12. */
  it('reads now on the broker’s clock from his instant and the broker’s offset', () => {
    const now = new Date('2026-10-12T03:20:00+03:30')
    expect(brokerDayOfUnix(brokerNowUnix(now, 180))).toBe('2026-10-12')
    expect(brokerNowUnix(now, 180)).toBe(DAY_START + 2 * 3_600 + 50 * 60)
  })

  /** Rollover: a loss closed in yesterday's last second is yesterday's, and the new day starts clean. */
  it('splits one read at midnight: yesterday’s loss is history, not today’s', () => {
    const yesterday = deal({ entry: 'OUT', profit_minor: -15_000, broker_time_unix: DAY_START - 1 })
    const today = deal({ entry: 'OUT', profit_minor: -2_000, broker_time_unix: DAY_START })
    const tomorrow = deal({ entry: 'IN', broker_time_unix: DAY_START + 86_400 })
    const deposit = { ticket: 'DEAL:400000009', broker_time_unix: DAY_START - 60, amount_minor: 100_000 }
    const split = splitDay({ deals: [today, tomorrow, yesterday], balance_deals: [deposit] }, DAY_START)
    expect(split.history).toEqual({ pnl_minor: -15_000, peak_pnl_minor: 0 })
    expect(split.today).toEqual({ deals: [today], balanceDeals: [], closingsBefore: [yesterday], openingsBefore: [], dealsBefore: [], anythingBefore: true })
  })

  /**
   * 5L-B2 (`data-integrity-reviewer`): gold position 2 is held across midnight; position 1, the pyramid's first leg, was
   * opened and closed yesterday. Every older deal on gold is handed on, so the pyramid is the one the sync sees — and
   * none on a symbol with nothing open, and none of it in any figure of today's.
   */
  it('hands on every older deal on a symbol with a position open now, for the pyramids alone', () => {
    const first = deal({ entry: 'IN', position_id: 1, broker_time_unix: DAY_START - 7_200 })
    const held = deal({ entry: 'IN', position_id: 2, broker_time_unix: DAY_START - 3_600 })
    const firstOut = deal({ entry: 'OUT', position_id: 1, profit_minor: -5_000, broker_time_unix: DAY_START - 1_800 })
    const other = deal({ entry: 'IN', position_id: 3, symbol: 'US30', broker_time_unix: DAY_START - 900 })
    const split = splitDay({ deals: [other, firstOut, held, first], balance_deals: [] }, DAY_START, new Set(['POSITION:2']))
    expect(split.today.dealsBefore).toEqual([first, held, firstOut])
    expect(split.today.openingsBefore).toEqual([held])
    expect(split.today.deals).toEqual([])
    expect(splitDay({ deals: [first, held, firstOut], balance_deals: [] }, DAY_START).today.dealsBefore).toEqual([])
  })
})

describe('the guard’s memory is what already fired', () => {
  const busy = () => facts({
    deals: [deal({ entry: 'OUT', profit_minor: -12_000 }), deal({ entry: 'IN', position_id: 386_300_001, broker_time_unix: NOON - 3_000 })],
    positions: [position({ ticket: 'POSITION:386300001', stop_scaled: null, volume_lots_hundredths: 15 })],
    floating_minor: -4_000,
  })

  /** A terminal that reconnects, or a journal restarted mid-day, sees the same facts and the same stored alerts. */
  it('fires nothing twice when the same facts come back', () => {
    const first = evaluate(busy(), [])
    expect(first.alerts.map((alert) => alert.rule)).toEqual(['R1', 'R3', 'R5'])
    expect(evaluate(busy(), firedFrom(first.alerts)).alerts).toEqual([])
  })

  it('says which rules it could not judge, and still judges the rest', () => {
    const blind = evaluate(facts({ today: 'unread', history: null, settings: { max_trades_per_day: 3, allowed_from_minute: 0, allowed_to_minute: 60 } }), [])
    expect(blind.unavailable).toEqual(['R1', 'R2', 'R4', 'R5', 'R6', 'R7', 'R8', 'R10', 'R12', 'R17', 'R25', 'R26'])
    expect(blind.figures).toBeNull()
  })

  it('has exactly the rules of the spec’s table and Addendum B’s, each once — R18 and R19 being the recording’s, not the engine’s', () => {
    expect(GUARD_RULES.map((rule) => rule.id)).toEqual(RULE_IDS.filter((id) => !RECORDING_RULE_IDS.includes(id)))
  })
})
