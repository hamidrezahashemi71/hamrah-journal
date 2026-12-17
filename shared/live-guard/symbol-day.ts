import { riskBudgetMinor } from '../risk.ts'
import type { Deal } from '../schemas/deal.ts'
import { legOf } from './budget.ts'
import { dealMoneyMinor, type DayFigures } from './day-figures.ts'
import type { GuardFacts } from './facts.ts'
import type { FrameFigures } from '../schemas/risk-frame.ts'

/**
 * **A symbol's broker day against his cap for it** (RISK-FRAME-1, D-1207; the plan's §1.3 and §2.4) — pure.
 *
 * - `realized_minor`: Σ `dealMoneyMinor` of today's deals on the symbol — R1's `realized_minor`, split by symbol (MetaTrader's
 *   figure, D-388: no card figure in the guard). A balance row carries no symbol and never counts.
 * - `loss_minor`: the realized loss, never below zero. **Realized, not floating**: a floating loss recovers, a closed one is
 *   the day's fact (R33).
 * - `open_risk_minor`: its open positions' risk to their stops with the exit cost — the legs R9 counts; null when one of
 *   them is not known (no stop, unpriced, no commission to read), never a guess.
 * - `cap_minor`: `day_loss_max_bp` of the day's start balance, rounded as R1's limit is (`riskBudgetMinor`). Never halved.
 *
 * Only a symbol he gave a day cap is here: one without is judged by R1 and R9 alone, which already bound it.
 */
export interface SymbolDay {
  readonly symbol: string
  readonly cap_bp: number
  readonly cap_minor: number
  readonly realized_minor: number
  readonly loss_minor: number
  readonly open_risk_minor: number | null
}

/** The realized result of today's deals on one symbol. */
export function symbolRealizedMinor(deals: readonly Deal[], symbol: string): number {
  return deals.filter((deal) => deal.symbol === symbol).reduce((sum, deal) => sum + dealMoneyMinor(deal), 0)
}

/** Whether any symbol of the account has a day cap of its own — R33 is off while none has. */
export function anyDayCap(instruments: ReadonlyMap<string, FrameFigures>): boolean {
  return [...instruments.values()].some((instrument) => instrument.day_loss_max_bp !== null)
}

/** Every capped symbol's day. Null when today's deals were not read or the day has no basis — as R1's figures are. */
export function symbolDays(facts: GuardFacts, figures: DayFigures | null): readonly SymbolDay[] | null {
  const today = facts.today
  if (today === null || figures === null) return null
  const openings = [...today.openingsBefore, ...figures.openings]
  return [...facts.instruments].flatMap(([symbol, instrument]) => {
    const cap_bp = instrument.day_loss_max_bp
    if (cap_bp === null) return []
    const realized_minor = symbolRealizedMinor(today.deals, symbol)
    const legs = facts.positions.filter((position) => position.symbol === symbol).map((position) => legOf(position, facts, openings))
    const open_risk_minor = legs.reduce<number | null>((sum, leg) => (sum === null || typeof leg === 'string' ? null : sum + leg.risk_minor), 0)
    return [{
      symbol, cap_bp, cap_minor: riskBudgetMinor(cap_bp, figures.balance_at_day_start_minor),
      realized_minor, loss_minor: Math.max(0, -realized_minor), open_risk_minor,
    }]
  })
}

/** What is left of the symbol's cap if every open position on it stops out: null while its open risk is not known. */
export function symbolRoomMinor(day: SymbolDay): number | null {
  return day.open_risk_minor === null ? null : day.cap_minor - day.loss_minor - day.open_risk_minor
}
