import type { InstrumentSpec } from '../risk.ts'
import type { LivePosition } from '../schemas/live.ts'
import { instrumentOf, liveRiskMinor, perTradeRiskMinor } from './budget.ts'
import { groupSubject, hasFired } from './facts.ts'
import { anyRiskFrame } from './symbol-frame.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R4 — the risk open on a symbol exceeds the per-trade risk** (level 2).
 *
 * The limit is the account's own `risk_pct_max_bp` of the balance at broker-day start — **halved while R8 is active**
 * (rule 15c); on a symbol he framed, the smaller of its own figure and the account's (RISK-FRAME-1, D-1207). Off only
 * where neither the account nor any symbol has one. Risk is what is lost if the stops are hit now: stop distance × volume
 * × the instrument's value.
 *
 * - **Positions of one symbol and direction are judged together** — a pyramid's legs are one risk, summed leg by leg
 *   to each leg's own stop.
 * - **A stop at or beyond the entry risks nothing**, never less than nothing: a locked profit does not buy room.
 * - A position with no stop has no risk to compute — that is R3's alert, and it is left out of the sum.
 * - **A symbol the journal has no instrument for is not guessed** (D-252): `unpricedSymbols` names it on screen.
 *
 * The subject is the group's tickets, so adding a leg is a new alert and the same legs never alert twice. What one
 * position risks is `budget.ts`'s `liveRiskMinor` — the same figure the daily budget sums.
 */

/**
 * **Of the unpriced symbols, the ones this account DOES define — at another scale than its terminal quotes** (INSTR-1).
 * The two need different things from him: an undefined symbol is defined from the terminal once; a scale that differs
 * means the definition and the terminal no longer describe the same instrument, and nothing here resolves that.
 */
export function scaleDifferingSymbols(positions: readonly LivePosition[], instruments: ReadonlyMap<string, InstrumentSpec>): string[] {
  const differs = (position: LivePosition): boolean => {
    const instrument = instruments.get(position.symbol)
    return instrument !== undefined && instrument.price_scale !== position.price_scale
  }
  return [...new Set(positions.filter(differs).map((position) => position.symbol))].sort()
}

/** Open symbols whose risk the guard cannot compute, in name order. */
export function unpricedSymbols(positions: readonly LivePosition[], instruments: ReadonlyMap<string, InstrumentSpec>): string[] {
  return [...new Set(positions.filter((position) => instrumentOf(position, instruments) === null).map((position) => position.symbol))].sort()
}

export const r4PositionRisk: GuardRule = {
  id: 'R4',
  judge({ facts, figures, drawdown, fired }) {
    if (facts.limits.risk_pct_max_bp === null && !anyRiskFrame(facts.instruments)) return []
    if (figures === null) return 'unavailable'

    const halved = drawdown?.active === true

    const groups = new Map<string, { symbol: string; direction: string; tickets: string[]; risk_minor: number }>()
    for (const position of facts.positions) {
      const instrument = instrumentOf(position, facts.instruments)
      const risk = instrument === null ? null : liveRiskMinor(position, instrument)
      if (risk === null) continue
      const key = `${position.symbol} ${position.direction}`
      const group = groups.get(key) ?? { symbol: position.symbol, direction: position.direction, tickets: [], risk_minor: 0 }
      group.tickets.push(position.ticket)
      group.risk_minor += risk
      groups.set(key, group)
    }

    return [...groups.values()].flatMap((group) => {
      const subject = groupSubject(group.tickets)
      const limit_minor = perTradeRiskMinor(facts, figures, drawdown, group.symbol)
      if (limit_minor === null || group.risk_minor <= limit_minor || hasFired(fired, 'R4', subject, 0)) return []
      return [{
        rule: 'R4' as const, level: 2 as const, subject, step: 0,
        measured: {
          symbol: group.symbol, direction: group.direction, positions: group.tickets.length,
          risk_minor: group.risk_minor, limit_minor, halved_by_drawdown: halved ? 1 : 0,
        },
      }]
    })
  },
}
