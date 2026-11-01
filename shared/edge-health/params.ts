import { E1_WAIT_BARS } from '../sim/player/decide.ts'
import { floorDiv, SP2L_RULES, type Ratio } from '../sp2l/params.ts'

/**
 * **The declared candidate — `pyramid_run.py`'s numbers, the run of folder `pyr_rr2.0_max2`** (SIG-C, D-886;
 * RESEARCH_RULES R1: the candidate is declared before it is run, and this job never tunes it).
 *
 * `python pyramid_run.py <out> 2.0 1.0 0.5 2`: TP at 2R, the stop 1.0 × ATR beyond the pre-signal bar (both SP2L's own,
 * `SP2L_RULES`), leg 2 at half leg 1's lots at +1R with leg 1 moved to E1, at most two trades a day; `P` for the rest.
 * A change to any of them is an owner's ruling with a new backtest folder (SIG-C §3) — never an edit here to make a
 * figure look better. `params.test.ts` pins each one to the reference's own value.
 *
 * Money is the account's own: the contract is the instrument's `value_per_unit_minor` (C4 — the reference's 100 oz is
 * XAUUSD's 10000), and the start is 10 000.00 of the account's currency. The two costs are the reference's `P` when the
 * bars carry no spread (the owner's plan-mode ruling R1 of 2026-11-02: MetaTrader's `/bars` answer has none).
 */
export interface Signal1Pyramid {
  readonly id: string
  readonly rewardR: number
  readonly addFraction: Ratio
  readonly maxTradesPerDay: number
  readonly riskBp: number
  readonly dayStopBp: number
  readonly startBalanceMinor: number
  readonly e1WaitBars: number
  readonly dayEndMinute: number
  readonly spreadWithoutBars: Ratio
  readonly commissionPerLotMinor: number
  readonly windowDays: number
  readonly catchUpBeforeMinute: number
  readonly saturdayFromMinute: number
  readonly fewTrendDays: number
}

export const SIGNAL1_PYRAMID: Signal1Pyramid = {
  /** The backtest folder these numbers are — the candidate's name in every record of it. */
  id: 'pyr_rr2.0_max2',
  rewardR: SP2L_RULES.rewardR,
  /** Leg 2's lots: ⌊leg 1 × ½⌋ to the hundredth (`ADD` 0.5), placed at E1 ± 1R. */
  addFraction: { num: 1, den: 2 },
  maxTradesPerDay: 2,
  /** Leg 1 risks 1 % of the day's opening balance (`risk_pct`). */
  riskBp: 100,
  /** No new trade once the day's realised net is −2 % of its opening balance or worse (`daily_budget_pct`). */
  dayStopBp: 200,
  /** `start_balance` 10 000, in minor units of the account's currency. */
  startBalanceMinor: 1_000_000,
  /** Bars an E1 limit waits after the key bar (`e1_wait_bars`) — the one constant the simulator's player uses too. */
  e1WaitBars: E1_WAIT_BARS,
  /** Everything is flat at the first bar at or after 23:50 broker, or the first bar of another day (`day_end`). */
  dayEndMinute: 23 * 60 + 50,
  /** `P["spread"]`, 0.30 of a price unit, for bars that carry none — a cost, not a threshold (R3 governs thresholds). */
  spreadWithoutBars: { num: 3, den: 10 },
  /** `P["commission_per_lot_rt"]`, 6.30 per lot round trip, in minor units. */
  commissionPerLotMinor: 630,
  /** The window: the last 60 broker days with bars. */
  windowDays: 60,
  /** A week's run missed over the weekend is caught up on a weekday only before 09:30 broker (the owner's ruling R4). */
  catchUpBeforeMinute: 9 * 60 + 30,
  /** The run starts an hour into Saturday: by then no bar of Friday can still be forming, whatever the host clock's
   *  residual against the broker's (R4 — D-859's lesson: a bar read before its last tick is wrong for good). */
  saturdayFromMinute: 60,
  /** Below this many trend days the line is greyed «نمونه کم» (the brief). */
  fewTrendDays: 8,
}

export const BP = 10_000
export const HUNDREDTHS = 100

/** `n / d` to the nearest integer, d > 0, a half away from zero — how R and money are rounded here (`trade-outcome.ts`). */
export function roundHalfAway(n: number, d: number): number {
  const magnitude = floorDiv(2 * Math.abs(n) + d, 2 * d)
  return n < 0 && magnitude !== 0 ? -magnitude : magnitude
}

/** A product that must stay an exact integer — refused, never rounded, past 2^53. */
export function exact(value: number, what: string): number {
  if (!Number.isSafeInteger(value)) throw new Error(`${what} is not an exact integer: ${String(value)}`)
  return value
}
