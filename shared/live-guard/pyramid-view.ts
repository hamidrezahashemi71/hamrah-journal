import { pyramidsOf, type PyramidLeg } from '../pyramids.ts'
import { riskForVolumeMinor } from '../risk.ts'
import type { Deal } from '../schemas/deal.ts'
import type { LivePosition } from '../schemas/live.ts'
import { exitCostMinor, instrumentOf, legRiskMinor, liveRiskMinor, perTradeRiskMinor, roomMinor, type DayBudget, type EarlierLeg } from './budget.ts'
import { dealMoneyMinor, type DayFigures, type Drawdown } from './day-figures.ts'
import { numberOfTicket, type GuardFacts, type SizedLeg } from './facts.ts'

/**
 * **The pyramids of the day, as the guard sees them** (5L-B2). Pure, and derived once per tick for R10–R12 and the
 * sizing panel alike.
 *
 * - `legs` — which pyramid each position is a leg of, from the deals alone (`shared/pyramids.ts`): today's, and every
 *   older deal on a symbol with a position open now — the same deals the day sync numbers a card's leg from.
 * - `fresh` — the open legs the guard has no row for yet and can size now. **A leg is sized once, at the first tick its
 *   risk is known**, and the tick writes it down (`pyramid_legs`): the room it was sized in cannot be rebuilt once
 *   the stops have moved. Nothing is sized while there is no budget, or while the risk used is unknown.
 *
 * **The room before a leg** is the budget less what is used without that leg and every fresh leg opened after it —
 * their risk, their exit cost and what their opening deals paid: the nearest the guard can stand to the moment it was
 * opened, a tick later, and the room the sizing panel showed him then.
 *
 * **A two-target plan's halves are one leg, judged once on their sum** (PLAN-PARTS-2, D-1241) — each alone would pass at up to twice
 * the allowance. Seen together, the first half's row carries the pair's allowance and its summed risk, and it is `judged` on that
 * sum. The second's row is written at the same leg with no allowance ("not judged on its own"), so every look-up of a leg takes
 * the row that has one (`legRowOf`). When the first was recorded before the second opened, the pair is judged as the second is
 * seen, on both, against what the first was allowed.
 */

/** A leg sized on this tick: its row, and what R11 needs beside it. */
export interface FreshLeg extends SizedLeg {
  readonly position: LivePosition
  /** What closing the leg will cost — judged with its risk by R11, and stored on no row. */
  readonly exit_minor: number
  /** What one lot step risks at this leg's stop distance — R11's tolerance. */
  readonly step_risk_minor: number
  /** What R11 judges here: the leg's own risk, or its pair's — null for a half whose pair is judged at the other. */
  readonly judged: JudgedRisk | null
}

export interface JudgedRisk {
  readonly allowed_risk_minor: number | null
  readonly risk_minor: number
  readonly exit_minor: number
  readonly volume_lots_hundredths: number
  /** The other half's ticket, when R11 may have spoken of this pair already. */
  readonly after: string | null
}

export interface PyramidView {
  readonly legs: ReadonlyMap<number, PyramidLeg>
  readonly fresh: readonly FreshLeg[]
}

export const positionIdOf = (position: LivePosition): number => Number(numberOfTicket(position.ticket))

/** A fresh leg as the row the tick writes: the six facts, without the position it was read off. */
export const rowOf = (leg: FreshLeg): SizedLeg => ({
  position_id: leg.position_id, pyramid_id: leg.pyramid_id, leg_index: leg.leg_index,
  room_before_minor: leg.room_before_minor, allowed_risk_minor: leg.allowed_risk_minor, risk_minor: leg.risk_minor,
})

/** A leg's row: of a pair's two, the one that holds the allowance. */
export function legRowOf<T extends Pick<SizedLeg, 'pyramid_id' | 'leg_index' | 'allowed_risk_minor'>>(sized: readonly T[], pyramidId: string, legIndex: number): T | undefined {
  const rows = sized.filter((one) => one.pyramid_id === pyramidId && one.leg_index === legIndex)
  return rows.find((one) => one.allowed_risk_minor !== null) ?? rows[0]
}

/**
 * A pyramid's legs before `legIndex`, in order, each as it was recorded — a leg with no row stands as null, so the
 * chain breaks there instead of closing up over it.
 */
export function earlierLegs(sized: readonly SizedLeg[], pyramidId: string, legIndex: number): EarlierLeg[] {
  return Array.from({ length: legIndex - 1 }, (_, index) => {
    const leg = legRowOf(sized, pyramidId, index + 1)
    return leg === undefined ? null : { allowed_risk_minor: leg.allowed_risk_minor, room_before_minor: leg.room_before_minor }
  })
}

interface Uses {
  readonly risk_minor: number
  readonly exit_minor: number
}

/** What a leg seen for the first time is made of: its position, and the position's later half when that is new too. */
function openedNow(position: LivePosition, unsized: readonly LivePosition[], used: readonly (Uses | null)[], legs: ReadonlyMap<number, PyramidLeg>) {
  return unsized.flatMap((one, index) => {
    const its = legs.get(positionIdOf(one))
    const uses = used[index]
    const mine = one === position || (its?.state === 'leg' && its.half_of === positionIdOf(position))
    return !mine || uses === null || uses === undefined ? [] : [{ risk_minor: uses.risk_minor, exit_minor: uses.exit_minor, volume_lots_hundredths: one.volume_lots_hundredths }]
  })
}

/** The pair judged as its second half is seen, the first having its row already; null when the first is sized on this very look, or has closed. */
function lateHalf(
  facts: GuardFacts, openings: readonly Deal[], first: SizedLeg, mine: { readonly risk_minor: number; readonly exit_minor: number; readonly volume_lots_hundredths: number },
): JudgedRisk | null {
  const open = facts.legs.includes(first) ? facts.positions.find((position) => positionIdOf(position) === first.position_id) : undefined
  const exit_minor = open === undefined ? null : exitCostMinor(open, openings)
  if (open === undefined || exit_minor === null) return null
  return {
    allowed_risk_minor: first.allowed_risk_minor, risk_minor: first.risk_minor + mine.risk_minor, exit_minor: exit_minor + mine.exit_minor,
    volume_lots_hundredths: open.volume_lots_hundredths + mine.volume_lots_hundredths, after: open.ticket,
  }
}

/** Null when today's deals were not read: a pyramid is never made out from the open positions alone. */
export function pyramidView(facts: GuardFacts, figures: DayFigures | null, drawdown: Drawdown | null, budget: DayBudget | null): PyramidView | null {
  if (facts.today === null || figures === null) return null
  // Every deal that can bear on an open position's pyramid: the older ones on its symbol, and today's (`split-day.ts`).
  const legs = pyramidsOf([...facts.today.dealsBefore, ...facts.today.deals], facts.today.pairs)
  // What closing a leg will cost is its OPENING deal's share and nothing else — the list `dayBudget` reads it from.
  const openings = [...facts.today.openingsBefore, ...figures.openings]

  const room_minor = budget === null ? null : roomMinor(budget)
  if (room_minor === null) return { legs, fresh: [] }

  const recorded = new Set(facts.legs.map((leg) => leg.position_id))
  const unsized = facts.positions
    .filter((position) => !recorded.has(positionIdOf(position)) && legs.get(positionIdOf(position))?.state === 'leg')
    .sort((a, b) => a.opened_broker_time_unix - b.opened_broker_time_unix || positionIdOf(a) - positionIdOf(b))

  // What each fresh leg uses of the budget now — known for every one, since the room itself is known.
  const used = unsized.map((position) => {
    const instrument = instrumentOf(position, facts.instruments)
    const risk_minor = instrument === null ? null : liveRiskMinor(position, instrument)
    const exit_minor = exitCostMinor(position, openings)
    return instrument === null || risk_minor === null || exit_minor === null ? null : { instrument, risk_minor, exit_minor }
  })

  const sized: SizedLeg[] = [...facts.legs]
  const fresh: FreshLeg[] = []
  unsized.forEach((position, index) => {
    const mine = used[index]
    const leg = legs.get(positionIdOf(position))
    if (mine === null || mine === undefined || leg?.state !== 'leg' || budget === null || budget.budget_minor === null || budget.used.state === 'unknown') return
    // The budget as it stood without this leg and the fresh ones after it: their risk and exit cost out of the open
    // risk, and what their opening deals paid today out of the realized loss — the three things a leg costs (D-421).
    const later = new Set(unsized.slice(index).map((one) => positionIdOf(one)))
    const later_minor = used.slice(index).reduce((sum, one) => sum + (one === null ? 0 : one.risk_minor + one.exit_minor), 0)
    const paid_minor = figures.openings.reduce((sum, deal) => sum + (later.has(deal.position_id) ? dealMoneyMinor(deal) : 0), 0)
    const room_before_minor = budget.budget_minor - Math.max(0, -(figures.realized_minor - paid_minor)) - (budget.used.open_risk_minor - later_minor)
    const half_of = leg.half_of
    const firstRow = half_of === undefined ? undefined : sized.find((row) => row.position_id === half_of)
    const own = openedNow(position, unsized, used, legs)
    const risk_minor = own.reduce((sum, one) => sum + one.risk_minor, 0)
    const exit_minor = own.reduce((sum, one) => sum + one.exit_minor, 0)
    const volume_lots_hundredths = own.reduce((sum, one) => sum + one.volume_lots_hundredths, 0)
    const allowed_risk_minor = half_of !== undefined && firstRow !== undefined ? null
      // Its symbol's per-trade limit (RISK-FRAME-1, D-1207): the smaller of his frame for it and the account's.
      : legRiskMinor({ earlier: earlierLegs(sized, leg.pyramid_id, leg.leg_index), perTradeMinor: perTradeRiskMinor(facts, figures, drawdown, position.symbol), roomMinor: room_before_minor })
    const one: FreshLeg = {
      position_id: positionIdOf(position), pyramid_id: leg.pyramid_id, leg_index: leg.leg_index, room_before_minor: firstRow?.room_before_minor ?? room_before_minor,
      allowed_risk_minor,
      risk_minor,
      exit_minor,
      judged: firstRow !== undefined ? lateHalf(facts, openings, firstRow, { risk_minor, exit_minor, volume_lots_hundredths })
        : { allowed_risk_minor, risk_minor, exit_minor, volume_lots_hundredths, after: null },
      position,
      step_risk_minor: riskForVolumeMinor({
        instrument: mine.instrument, entryScaled: position.entry_scaled, stopScaled: position.stop_scaled ?? position.entry_scaled, volumeLotsHundredths: mine.instrument.lot_step,
      }),
    }
    sized.push(one)
    fresh.push(one)
  })
  return { legs, fresh }
}
