import { dayLimitCheck } from '../../day-limit.ts'
import type { GuardSettings } from '../../schemas/guard-settings.ts'
import { riskBudgetMinor, sizeForRisk, type InstrumentSpec } from '../../risk.ts'
import { survivalCapOf } from '../../live-guard/sizing-status.ts'
import { M1_SECONDS } from '../../sp2l/bars.ts'
import type { Sp2lHit } from '../../sp2l/detect.ts'
import { SP2L_RULES } from '../../sp2l/params.ts'
import { knownAt } from './hits.ts'

/**
 * **Whether the mechanical player takes a hit, and at what size** (SIM-4; the owner's rulings R3, R5, R6). Pure.
 *
 * His SIM account's own rules, read live, bind the player as they bind him — on the twin's own money:
 *
 * 1. `OFF` — the player is switched off: the hit is recorded, never taken (so switching on later never back-fills it).
 * 2. `NO_RISK_PCT` — his account has no risk % set: nothing is guessed in its place (R5).
 * 3. `HOLDING` — the twin holds an open position or a pending order: it never pyramids (v1).
 * 4. `DAY_CAP` — the twin's day has reached his daily loss limit (`dayLimitCheck`, the R1 figure he is judged by).
 * 5. `MAX_TRADES` — his trades-per-day limit, counted on the twin's own day.
 * 6. `RR_BELOW_MIN` — his minimum R:R above SP2L's own 2R. **Judged on the rule's 2R, not on the rounded ticks**: the
 *    detector rounds the stop outward by under a tick and the target to the nearest, so on gold `plannedRrHundredths`
 *    reads 1.98–1.99 for a 2R hit and a 2.00 minimum would refuse nearly every one; the card still shows its own R:R.
 * 7. The size — his risk % of the twin's day-opening balance, capped by R32's survival room when R32 is on, floored to
 *    the lot step (`sizeForRisk`): `NO_STOP_DISTANCE` / `BELOW_MIN_LOT` when there is none. No grade or news weight —
 *    those are his calls, and the player has none.
 *
 * Taken: an E1 limit set up the minute the hit is known, expiring six bars later (the reference's `e1_wait_bars`).
 */
export const SKIP_REASONS = ['OFF', 'NO_RISK_PCT', 'HOLDING', 'DAY_CAP', 'MAX_TRADES', 'RR_BELOW_MIN', 'NO_STOP_DISTANCE', 'BELOW_MIN_LOT'] as const
export type SkipReason = (typeof SKIP_REASONS)[number]

/** Bars an E1 limit waits for its fill (`sp2l_mini_backtest.py`'s `e1_wait_bars`). */
export const E1_WAIT_BARS = 6

/** His SIM account's rules, as the player reads them at each hit. */
export interface PlayerRules {
  readonly on: boolean
  readonly riskPctBp: number | null
  readonly rrMinHundredths: number | null
  readonly dailyLossMaxBp: number | null
  /** His guard settings: the trades-per-day limit, and R32's inputs. */
  readonly settings: GuardSettings
}

/** The twin at the hit's minute: its book on the replay, and its broker day from its own cards (`dayLoss`). */
export interface TwinDay {
  /** Its pending orders and open positions on the replay. */
  readonly open: number
  readonly dayStartMinor: number
  readonly dayNetMinor: number
  readonly tradesToday: number
}

export type Decision =
  | { readonly take: true; readonly lots_hundredths: number; readonly risk_minor: number; readonly setup: number; readonly expiry: number }
  | { readonly take: false; readonly reason: SkipReason }

const skip = (reason: SkipReason): Decision => ({ take: false, reason })

export function decide(hit: Sp2lHit, rules: PlayerRules, twin: TwinDay, instrument: InstrumentSpec): Decision {
  if (!rules.on) return skip('OFF')
  if (rules.riskPctBp === null) return skip('NO_RISK_PCT')
  if (twin.open > 0) return skip('HOLDING')
  if (dayLimitCheck(twin.dayNetMinor, twin.dayStartMinor, rules.dailyLossMaxBp)?.reached === true) return skip('DAY_CAP')
  const maxTrades = rules.settings.max_trades_per_day
  if (maxTrades !== null && twin.tradesToday >= maxTrades) return skip('MAX_TRADES')
  if (rules.rrMinHundredths !== null && SP2L_RULES.rewardR * 100 < rules.rrMinHundredths) return skip('RR_BELOW_MIN')

  const budget = riskBudgetMinor(rules.riskPctBp, twin.dayStartMinor)
  const survival = survivalCapOf(rules.settings, twin.dayStartMinor)
  const sized = sizeForRisk({ instrument, entryScaled: hit.e1_scaled, stopScaled: hit.sl_scaled, riskBudgetMinor: survival === null ? budget : Math.min(budget, survival.room_minor) })
  if (!sized.ok) return skip(sized.reason)
  const setup = knownAt(hit)
  return { take: true, lots_hundredths: sized.volume_lots_hundredths, risk_minor: sized.risk_actual_minor, setup, expiry: setup + E1_WAIT_BARS * M1_SECONDS }
}
