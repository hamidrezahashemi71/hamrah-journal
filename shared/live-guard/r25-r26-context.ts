import { alignmentOf, callsFor, contextAt, type ContextCall } from '../day-context/alignment.ts'
import { riskBudgetMinor, sizeForRisk, type InstrumentSpec } from '../risk.ts'
import type { Deal } from '../schemas/deal.ts'
import { hasFired, positionSubject, type GuardFacts } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R25 — a fill against the day's context, larger than the context allows** (level 2) and **R26 — a fill while the
 * day has no context** (level 1). CTX-1, D-561. Both judge each of the broker day's opening deals against the call **in
 * force at its fill time** (`contextAt`), never the day's last: a LONG at 09:42 on a day turned نزولی → رنج at 09:43
 * was against the day.
 *
 * **Each fill is judged by its own symbol's calls** (DAY-SYMBOLS-1, D-1221): a call on gold neither weighs on an index's
 * fill (R25) nor answers for it (R26). A call that names no symbol, from before 0095, is every symbol's of its day.
 *
 * R25's size is `base_lots × w_ctx` and nothing else — no news, no drawdown (owner's brief): the base is the
 * account's own per-trade risk on the balance at the broker day's start, unhalved, at the position's stop as it stands.
 * It is the lots actually filled that are judged — MetaTrader's figure, never a card's (D-388) — and R4 and R11 keep
 * judging the real risk of what was placed, unchanged.
 */

/** The instant a broker time was, in ms: the broker's wall clock back to UTC. */
export const fillInstantMs = (brokerTimeUnix: number, brokerOffsetMinutes: number): number => (brokerTimeUnix - brokerOffsetMinutes * 60) * 1000

/** An opening deal's side: a buy opens a long. */
const directionOf = (deal: Pick<Deal, 'deal_type'>): 'LONG' | 'SHORT' => (deal.deal_type === 'BUY' ? 'LONG' : 'SHORT')

/** The call in force on the deal's own symbol at its fill, or null when that symbol had none yet. */
const callAtFill = (facts: GuardFacts, opening: Pick<Deal, 'symbol' | 'broker_time_unix'>): ContextCall | null =>
  contextAt(callsFor(facts.contexts, opening.symbol), fillInstantMs(opening.broker_time_unix, facts.brokerOffsetMinutes))

export type AgainstVerdict =
  | { readonly state: 'over'; readonly allowed_lots_hundredths: number }
  | { readonly state: 'within'; readonly allowed_lots_hundredths: number }
  /** No stop yet, or one at or beyond the entry: there is no distance to size by. Judged again on a later tick. */
  | { readonly state: 'no-distance' }

/**
 * **R25's decision, pure** — the lots filled against `round_down_to_step(base × w_ctx)` at this stop. A size below the
 * minimum lot allows nothing, so any fill is over it.
 */
export function againstVerdict(input: {
  readonly instrument: InstrumentSpec
  readonly direction: 'LONG' | 'SHORT'
  readonly entryScaled: number
  readonly stopScaled: number | null
  readonly lotsHundredths: number
  readonly baseRiskMinor: number
  readonly weightBp: number
}): AgainstVerdict {
  const { entryScaled, stopScaled, direction } = input
  if (stopScaled === null || (direction === 'LONG' ? stopScaled >= entryScaled : stopScaled <= entryScaled)) return { state: 'no-distance' }
  const sized = sizeForRisk({ instrument: input.instrument, entryScaled, stopScaled, riskBudgetMinor: input.baseRiskMinor, weightBp: input.weightBp })
  const allowed = sized.ok ? sized.volume_lots_hundredths : 0
  return { state: input.lotsHundredths > allowed ? 'over' : 'within', allowed_lots_hundredths: allowed }
}

export const r26NoContext: GuardRule = {
  id: 'R26',
  judge({ facts, figures, fired }) {
    if (figures === null) return 'unavailable'
    return figures.openings.flatMap((opening) => {
      const subject = positionSubject(opening.position_id)
      if (hasFired(fired, 'R26', subject, 0)) return []
      if (callAtFill(facts, opening) !== null) return []
      return [{ rule: 'R26' as const, level: 1 as const, subject, step: 0, measured: { symbol: opening.symbol, direction: directionOf(opening) } }]
    })
  },
}

export const r25AgainstContext: GuardRule = {
  id: 'R25',
  judge({ facts, figures, fired }) {
    const riskPct = facts.limits.risk_pct_max_bp
    if (riskPct === null) return [] // no per-trade risk of his own: no base to size by, so the rule is off
    if (figures === null) return 'unavailable'
    const baseRiskMinor = riskBudgetMinor(riskPct, figures.balance_at_day_start_minor)
    return figures.openings.flatMap((opening) => {
      const subject = positionSubject(opening.position_id)
      if (hasFired(fired, 'R25', subject, 0)) return []
      const direction = directionOf(opening)
      const call = callAtFill(facts, opening)
      if (call === null || alignmentOf(direction, call.context) !== 'AGAINST') return []
      // The position as it stands now: its stop is what sizes the fill. Closed, or a symbol the journal cannot price — not judged.
      const position = facts.positions.find((open) => open.ticket === subject)
      const instrument = facts.instruments.get(opening.symbol)
      if (position === undefined || instrument === undefined || position.price_scale !== instrument.price_scale) return []
      const verdict = againstVerdict({
        instrument, direction, entryScaled: position.entry_scaled, stopScaled: position.stop_scaled,
        lotsHundredths: opening.volume_lots_hundredths, baseRiskMinor, weightBp: facts.settings.ctx_against_bp,
      })
      if (verdict.state !== 'over') return []
      return [{
        rule: 'R25' as const, level: 2 as const, subject, step: 0,
        measured: {
          symbol: opening.symbol, direction, context: call.context, volume_lots_hundredths: opening.volume_lots_hundredths,
          allowed_lots_hundredths: verdict.allowed_lots_hundredths, weight_bp: facts.settings.ctx_against_bp, base_risk_minor: baseRiskMinor,
        },
      }]
    })
  },
}
