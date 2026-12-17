import { dayBudget, type DayBudget } from './budget.ts'
import { dayBasis, dayFigures, drawdownOf, type DayBasis, type DayFigures, type Drawdown } from './day-figures.ts'
import { propFigures, type PropFigures } from './prop.ts'
import { propDrawdown as propDrawdownOf, type PropDrawdown } from './prop-drawdown.ts'
import { pyramidView, type PyramidView } from './pyramid-view.ts'
import type { Alert, Fired, GuardFacts, RuleId } from './facts.ts'
import { r1DailyLoss } from './r1-daily-loss.ts'
import { r2OpenAfterLimit } from './r2-open-after-limit.ts'
import { r3NoStop } from './r3-no-stop.ts'
import { r4PositionRisk, scaleDifferingSymbols, unpricedSymbols } from './r4-position-risk.ts'
import { r5RevengeWindow } from './r5-revenge-window.ts'
import { r6MaxTrades, r7AllowedHours } from './r6-r7-openings.ts'
import { r8Drawdown } from './r8-drawdown.ts'
import { r9Budget } from './r9-budget.ts'
import { r10AddBeforeBreakEven, r11LegOverFormula, r12TooManyAdds } from './r10-r12-pyramid.ts'
import { r13aLockNotSecured, r13bOpenAfterLock, r13ProfitLock } from './r13-profit-lock.ts'
import { r14BeforeDayEnd } from './r14-before-day-end.ts'
import { r15DayStart } from './r15-day-start.ts'
import { r16StopWidened } from './r16-stop-widened.ts'
import { r17WriteTheReason } from './r17-reason.ts'
import { r20AlternativesBothOpen } from './r20-alternatives-both-open.ts'
import { r25AgainstContext, r26NoContext } from './r25-r26-context.ts'
import { r27OpenRisk, r28FloatingLoss } from './r27-r28-prop.ts'
import { r29MoodGate } from './r29-mood-gate.ts'
import { r30DailyDrawdown, r31TotalDrawdown } from './r30-r31-prop-drawdown.ts'
import { r33SymbolDay } from './r33-symbol-day.ts'
import type { GuardRule } from './rule.ts'
import { surviveFacts, type SurviveFacts } from '../survive/tomorrow.ts'

/**
 * **The live guard's one evaluator** (5L-A, spec §2: "one tested source of truth"). Pure: facts in, alerts out.
 *
 * `GUARD_RULES` is the only list of rules there is. Adding one is a file and a line here; nothing branches on a rule's
 * id anywhere else. The guard **warns and never acts** — nothing below can reach MetaTrader, and nothing here blocks
 * a save (spec §1.1, §1.3).
 */
export const GUARD_RULES: readonly GuardRule[] = [
  r1DailyLoss, r2OpenAfterLimit, r3NoStop, r4PositionRisk, r5RevengeWindow, r6MaxTrades, r7AllowedHours, r8Drawdown,
  r9Budget, r10AddBeforeBreakEven, r11LegOverFormula, r12TooManyAdds, r13ProfitLock, r13aLockNotSecured, r13bOpenAfterLock, r14BeforeDayEnd, r15DayStart, r16StopWidened,
  r17WriteTheReason, r20AlternativesBothOpen, r25AgainstContext, r26NoContext, r27OpenRisk, r28FloatingLoss, r29MoodGate,
  r30DailyDrawdown, r31TotalDrawdown, r33SymbolDay,
]

export interface Evaluation {
  /** The alerts to store now. Everything that already fired today is left out, so storing them twice changes nothing. */
  readonly alerts: readonly Alert[]
  /** Rules that could not be judged because a fact they need was not read — shown, never silently skipped. */
  readonly unavailable: readonly RuleId[]
  /** Rules that need the recorder, on an account where none runs: not available there (Addendum B §12). */
  readonly noRecorder: readonly RuleId[]
  /** Open symbols the journal has no instrument for: their risk is not computed, and not guessed. */
  readonly unpriced: readonly string[]
  /** Of `unpriced`: defined on this account, at another scale than the terminal quotes. The rest are not defined on it. */
  readonly scaleDiffers: readonly string[]
  readonly figures: DayFigures | null
  /** What the day is judged from (D-829): `unknown` — it has no basis, so `figures` is null. Null when today's deals were not read. */
  readonly basis: DayBasis['from'] | null
  readonly drawdown: Drawdown | null
  readonly budget: DayBudget | null
  /** The day's pyramids; `fresh` are the legs sized on this judging, for the tick to write down beside its alerts. */
  readonly pyramids: PyramidView | null
  /** The prop firm's two limits (`prop.ts`), for the strip and the sizing cap. */
  readonly prop: PropFigures | null
  /** The prop firm's daily and total drawdown (`prop-drawdown.ts`), for the strip and the sizing cap. */
  readonly propDrawdown: PropDrawdown | null
  /** «فردا معامله می‌کنم؟»'s rows (SURVIVE-1, `shared/survive/tomorrow.ts`) — the strip's line and each new leg's frozen state. */
  readonly survive: SurviveFacts | null
}

/**
 * `fired` is what `alert_events` already holds for this broker day. It is the guard's whole memory: a terminal that
 * reconnects, or a journal restarted mid-day, hands the same facts and the same `fired` back and gets no alert twice.
 */
export function evaluate(facts: GuardFacts, fired: readonly Fired[]): Evaluation {
  const figures = dayFigures(facts)
  const drawdown = drawdownOf(facts, figures)
  const budget = dayBudget(facts, figures)
  const pyramids = pyramidView(facts, figures, drawdown, budget)
  const prop = propFigures(facts, figures, budget)
  const propDrawdown = propDrawdownOf(facts, figures, drawdown, fired, budget?.used.state === 'known' ? budget.used.open_risk_minor : null)
  const context = { facts, figures, drawdown, budget, pyramids, prop, propDrawdown, fired }

  const alerts: Alert[] = []
  const unavailable: RuleId[] = []
  const noRecorder: RuleId[] = []
  for (const rule of GUARD_RULES) {
    const verdict = rule.judge(context)
    if (verdict === 'unavailable') unavailable.push(rule.id)
    else if (verdict === 'no-recorder') noRecorder.push(rule.id)
    else alerts.push(...verdict)
  }
  const survive = surviveFacts({ budget, propDrawdown, dailyLossBp: facts.limits.daily_loss_max_bp, chanceAgain: facts.settings.prop_chance_again })
  return { alerts, unavailable, noRecorder, unpriced: unpricedSymbols(facts.positions, facts.instruments), scaleDiffers: scaleDifferingSymbols(facts.positions, facts.instruments), figures, basis: dayBasis(facts)?.from ?? null, drawdown, budget, pyramids, prop, propDrawdown, survive }
}
