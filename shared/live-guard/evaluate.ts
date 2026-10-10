import { dayFigures, drawdownOf, type DayFigures, type Drawdown } from './day-figures.ts'
import type { Alert, Fired, GuardFacts, RuleId } from './facts.ts'
import { r1DailyLoss } from './r1-daily-loss.ts'
import { r2OpenAfterLimit } from './r2-open-after-limit.ts'
import { r3NoStop } from './r3-no-stop.ts'
import { r4PositionRisk, unpricedSymbols } from './r4-position-risk.ts'
import { r5RevengeWindow } from './r5-revenge-window.ts'
import { r6MaxTrades, r7AllowedHours } from './r6-r7-openings.ts'
import { r8Drawdown } from './r8-drawdown.ts'
import type { GuardRule } from './rule.ts'

/**
 * **The live guard's one evaluator** (5L-A, spec §2: "one tested source of truth"). Pure: facts in, alerts out.
 *
 * `GUARD_RULES` is the only list of rules there is. Adding one is a file and a line here; nothing branches on a rule's
 * id anywhere else. The guard **warns and never acts** — nothing below can reach MetaTrader, and nothing here blocks
 * a save (spec §1.1, §1.3).
 */
export const GUARD_RULES: readonly GuardRule[] = [
  r1DailyLoss, r2OpenAfterLimit, r3NoStop, r4PositionRisk, r5RevengeWindow, r6MaxTrades, r7AllowedHours, r8Drawdown,
]

export interface Evaluation {
  /** The alerts to store now. Everything that already fired today is left out, so storing them twice changes nothing. */
  readonly alerts: readonly Alert[]
  /** Rules that could not be judged because a fact they need was not read — shown, never silently skipped. */
  readonly unavailable: readonly RuleId[]
  /** Open symbols the journal has no instrument for: their risk is not computed, and not guessed. */
  readonly unpriced: readonly string[]
  readonly figures: DayFigures | null
  readonly drawdown: Drawdown | null
}

/**
 * `fired` is what `alert_events` already holds for this broker day. It is the guard's whole memory: a terminal that
 * reconnects, or a journal restarted mid-day, hands the same facts and the same `fired` back and gets no alert twice.
 */
export function evaluate(facts: GuardFacts, fired: readonly Fired[]): Evaluation {
  const figures = dayFigures(facts)
  const drawdown = drawdownOf(facts, figures)
  const context = { facts, figures, drawdown, fired }

  const alerts: Alert[] = []
  const unavailable: RuleId[] = []
  for (const rule of GUARD_RULES) {
    const verdict = rule.judge(context)
    if (verdict === 'unavailable') unavailable.push(rule.id)
    else alerts.push(...verdict)
  }
  return { alerts, unavailable, unpriced: unpricedSymbols(facts.positions, facts.instruments), figures, drawdown }
}
