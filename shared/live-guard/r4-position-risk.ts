import { riskBudgetMinor, riskForVolumeMinor, type InstrumentSpec } from '../risk.ts'
import type { LivePosition } from '../schemas/live.ts'
import { hasFired } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R4 — the risk open on a symbol exceeds the per-trade risk** (level 2).
 *
 * The limit is the account's own `risk_pct_max_bp` of the balance at broker-day start — **halved while R8 is active**
 * (rule 15c). Risk is what is lost if the stops are hit now: stop distance × volume × the instrument's value.
 *
 * - **Positions of one symbol and direction are judged together** — a pyramid's legs are one risk, summed leg by leg
 *   to each leg's own stop.
 * - **A stop at or beyond the entry risks nothing**, never less than nothing: a locked profit does not buy room.
 * - A position with no stop has no risk to compute — that is R3's alert, and it is left out of the sum.
 * - **A symbol the journal has no instrument for is not guessed** (D-252): `unpricedSymbols` names it on screen.
 *
 * The subject is the group's tickets, so adding a leg is a new alert and the same legs never alert twice.
 */

/** What is lost if this position's stop is hit now, or null when it has no stop. */
export function liveRiskMinor(position: LivePosition, instrument: InstrumentSpec): number | null {
  if (position.stop_scaled === null) return null
  const losing = position.direction === 'LONG' ? position.stop_scaled < position.entry_scaled : position.stop_scaled > position.entry_scaled
  if (!losing) return 0
  return riskForVolumeMinor({
    instrument, entryScaled: position.entry_scaled, stopScaled: position.stop_scaled, volumeLotsHundredths: position.volume_lots_hundredths,
  })
}

/** The journal's instrument for a position, only when both agree on the price's scale. */
function instrumentOf(position: LivePosition, instruments: ReadonlyMap<string, InstrumentSpec>): InstrumentSpec | null {
  const instrument = instruments.get(position.symbol)
  return instrument === undefined || instrument.price_scale !== position.price_scale ? null : instrument
}

/** Open symbols whose risk the guard cannot compute, in name order. */
export function unpricedSymbols(positions: readonly LivePosition[], instruments: ReadonlyMap<string, InstrumentSpec>): string[] {
  return [...new Set(positions.filter((position) => instrumentOf(position, instruments) === null).map((position) => position.symbol))].sort()
}

/** `POSITION:386788801` → `386788801`: a group's subject holds the numbers alone, so twenty legs still fit. */
const numberOf = (ticket: string): string => ticket.slice(ticket.indexOf(':') + 1)

export const r4PositionRisk: GuardRule = {
  id: 'R4',
  judge({ facts, figures, drawdown, fired }) {
    const limitBp = facts.limits.risk_pct_max_bp
    if (limitBp === null) return []
    if (figures === null) return 'unavailable'

    const halved = drawdown?.active === true
    const limit_minor = riskBudgetMinor(halved ? Math.floor(limitBp / 2) : limitBp, figures.balance_at_day_start_minor)

    const groups = new Map<string, { symbol: string; direction: string; tickets: string[]; risk_minor: number }>()
    for (const position of facts.positions) {
      const instrument = instrumentOf(position, facts.instruments)
      const risk = instrument === null ? null : liveRiskMinor(position, instrument)
      if (risk === null) continue
      const key = `${position.symbol} ${position.direction}`
      const group = groups.get(key) ?? { symbol: position.symbol, direction: position.direction, tickets: [], risk_minor: 0 }
      group.tickets.push(numberOf(position.ticket))
      group.risk_minor += risk
      groups.set(key, group)
    }

    return [...groups.values()].flatMap((group) => {
      const subject = group.tickets.sort().join('+').slice(0, 200)
      if (group.risk_minor <= limit_minor || hasFired(fired, 'R4', subject, 0)) return []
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
