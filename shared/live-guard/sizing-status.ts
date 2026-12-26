import type { Deal } from '../schemas/deal.ts'
import type { LivePosition } from '../schemas/live.ts'
import { lockStops, perTradeRiskMinor, referenceCommissions, type CommissionReference, type EarlierLeg } from './budget.ts'
import type { Evaluation } from './evaluate.ts'
import type { GuardFacts } from './facts.ts'
import { earlierLegs, positionIdOf } from './pyramid-view.ts'
import { survivalRiskBp, survivalRiskMinor } from '../survive/survival-risk.ts'
import { symbolDays } from './symbol-day.ts'

/**
 * **What the sizing panel needs beyond the budget line** (5L-B2; Addendum B §6) — worked on the server from the same
 * evaluation the alerts came from, and carried on the guard's status. The panel then sizes as he types with
 * `pyramid-sizing.ts`'s own functions: one set of formulas, read twice.
 *
 * - `per_trade_minor` — the per-trade risk as R4 judges it now. Null when the account has no limit.
 * - `rr_min_hundredths` — the account's own minimum R:R, for the panel's one flag on a first leg. The account's
 *   setting, handed through; the guard judges nothing by it.
 * - `pyramids` — every pyramid with a leg open. `legs` counts all of its legs so far, closed ones included, so the
 *   next entry on that symbol and side is leg `legs + 1`; `at_risk` is how many open legs are not at break-even (B6), `at_risk_legs` which ones (FIELD-1B's «پلهٔ N»);
 *   `earlier` is each leg as first recorded, a leg with no row standing as null. `legs` is null when
 *   the deals do not say which pyramid an open position belongs to — nothing is guessed.
 * - `lock_stops` — while the profit lock holds: per open position, the stop that would secure the lock's level. Null
 *   when the lock is not active, or what the stops secure is not known.
 * - `survival` (SURVIVE-1, D-777) — R32: the survival risk per trade, the three figures it is worked from, and its money
 *   of the day's start balance — the sizing panel's fourth cap. Null while R32 is off.
 * - `allowed_setups` (SURVIVE-1 §3, D-781) — the account's setup list, for the panel's warning; null is any setup.
 * - `symbols` (RISK-FRAME-1, D-1207) — per instrument of the account, its per-trade figure: the smaller of his frame for it
 *   and the account's limit, as R4 judges that symbol. The panel sizes a symbol by its own; absent, by `per_trade_minor`.
 *   With a day cap, its day too (`symbol-day.ts`): the panel's room is the smaller of R9's and what the symbol has left.
 */
export interface SizingStatus {
  readonly per_trade_minor: number | null
  readonly rr_min_hundredths: number | null
  readonly max_adds: number | null
  readonly pyramids: readonly {
    readonly symbol: string
    readonly direction: 'LONG' | 'SHORT'
    readonly legs: number | null
    readonly at_risk: number
    /** The leg numbers of the open legs `at_risk` counts, lowest first — one whose number the deals do not say is left out. */
    readonly at_risk_legs: readonly number[]
    readonly earlier: readonly EarlierLeg[]
  }[]
  readonly lock_stops: readonly { readonly ticket: string; readonly symbol: string; readonly price_scale: number; readonly stop_scaled: number }[] | null
  /** Per symbol, what its newest opening deal paid — the commission the lots reserve. A symbol never traded has none. */
  readonly commissions: Readonly<Record<string, CommissionReference>>
  /** Absent from an older server's status, which is "off" too. */
  readonly survival?: SurvivalCap | null
  readonly allowed_setups?: readonly string[] | null
  /** Absent from an older server's status: every symbol then sizes by `per_trade_minor`. */
  readonly symbols?: readonly SymbolFrameStatus[]
}

/** One symbol's per-trade figure (RISK-FRAME-1): money of the day's start balance, halved under R8; null when no limit is set. */
export interface SymbolFrameStatus {
  readonly symbol: string
  readonly per_trade_minor: number | null
  /** Its day cap in money, of the day's start balance — R33's. Null with no cap; then the three day figures are null. */
  readonly day_cap_minor: number | null
  /** Today's realized loss on it, never below zero. */
  readonly day_loss_minor: number | null
  /** Its open positions' risk to their stops with the exit cost; null when one of them is not known. */
  readonly open_risk_minor: number | null
}

export interface SurvivalCap {
  readonly bp: number
  readonly dd_r_hundredths: number
  readonly safety_hundredths: number
  readonly total_bp: number
  /** The survival risk in money, of the day's start balance — as the per-trade risk is (`riskBudgetMinor`). */
  readonly room_minor: number
}

/** R32 of these settings, against the day's start balance. Null while R32 is off. */
export function survivalCapOf(settings: GuardFacts['settings'], balanceAtDayStartMinor: number): SurvivalCap | null {
  const { prop_total_dd_max_bp: total, strategy_max_dd_r_hundredths: dd, survival_safety_hundredths: safety } = settings
  const bp = survivalRiskBp(total, dd, safety)
  if (bp === null || total === null || dd === null) return null
  return { bp, dd_r_hundredths: dd, safety_hundredths: safety, total_bp: total, room_minor: survivalRiskMinor(bp, balanceAtDayStartMinor) }
}

/** B6's test: the stop at the entry or beyond it. Two prices compared — no instrument needed. A stopless leg is not. */
export const atBreakEven = ({ direction, stop_scaled, entry_scaled }: Pick<LivePosition, 'direction' | 'stop_scaled' | 'entry_scaled'>): boolean =>
  stop_scaled !== null && (direction === 'LONG' ? stop_scaled >= entry_scaled : stop_scaled <= entry_scaled)

/**
 * Null when today's deals were not read. `locked` is whether R13 has fired this broker day; the minimum R:R is the
 * account's; `history` is every deal of the read, oldest first — the commissions are read off it.
 */
export function sizingStatusOf(
  facts: GuardFacts, evaluation: Evaluation, locked: boolean, rrMinHundredths: number | null, history: readonly Deal[],
): SizingStatus | null {
  const { pyramids, figures, drawdown, budget } = evaluation
  if (pyramids === null || figures === null) return null
  const sized = [...facts.legs, ...pyramids.fresh]

  const groups = new Map<string, LivePosition[]>()
  for (const position of facts.positions) {
    const leg = pyramids.legs.get(positionIdOf(position))
    const key = leg?.state === 'leg' ? leg.pyramid_id : `? ${position.symbol} ${position.direction}`
    groups.set(key, [...(groups.get(key) ?? []), position])
  }

  const stops = locked && budget !== null ? lockStops(facts, budget) : null
  const days = new Map((symbolDays(facts, figures) ?? []).map((day) => [day.symbol, day]))
  return {
    per_trade_minor: perTradeRiskMinor(facts, figures, drawdown, null),
    rr_min_hundredths: rrMinHundredths,
    max_adds: facts.settings.max_adds,
    pyramids: [...groups].map(([key, open]) => {
      const [first] = open
      const known = !key.startsWith('?')
      const legs = known ? Math.max(0, ...[...pyramids.legs.values()].map((leg) => (leg.state === 'leg' && leg.pyramid_id === key ? leg.leg_index : 0))) : null
      // Leg numbers, each once: a two-target plan's halves are one leg (D-1241).
      const at_risk_legs = [...new Set(open.flatMap((position) => {
        const leg = pyramids.legs.get(positionIdOf(position))
        return atBreakEven(position) || leg?.state !== 'leg' ? [] : [leg.leg_index]
      }))].sort((a, b) => a - b)
      return {
        symbol: first?.symbol ?? '', direction: first?.direction ?? 'LONG', legs,
        at_risk: known ? at_risk_legs.length : open.filter((position) => !atBreakEven(position)).length,
        at_risk_legs,
        earlier: legs === null ? [] : earlierLegs(sized, key, legs + 1),
      }
    }),
    lock_stops: stops === null ? null : facts.positions.flatMap((position) => {
      const stop_scaled = stops.get(position.ticket)
      return stop_scaled === undefined ? [] : [{ ticket: position.ticket, symbol: position.symbol, price_scale: position.price_scale, stop_scaled }]
    }),
    commissions: referenceCommissions(history),
    survival: survivalCapOf(facts.settings, figures.balance_at_day_start_minor),
    allowed_setups: facts.settings.allowed_setups,
    symbols: [...facts.instruments.keys()].map((symbol) => {
      const day = days.get(symbol)
      return {
        symbol, per_trade_minor: perTradeRiskMinor(facts, figures, drawdown, symbol),
        day_cap_minor: day?.cap_minor ?? null, day_loss_minor: day?.loss_minor ?? null, open_risk_minor: day?.open_risk_minor ?? null,
      }
    }),
  }
}
