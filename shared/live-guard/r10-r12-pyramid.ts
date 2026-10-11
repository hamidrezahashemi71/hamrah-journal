import { qHundredths, roomMinor } from './budget.ts'
import { hasFired, positionSubject } from './facts.ts'
import { positionIdOf } from './pyramid-view.ts'
import type { GuardRule } from './rule.ts'
import { atBreakEven } from './sizing-status.ts'

/**
 * **R10, R11, R12 — the pyramid's three rules** (Addendum B §5; rulings B6, B7, B8). Each is level 2, fires once per
 * leg, and is an alert only: nothing here blocks an order, and the guard cannot reach MetaTrader at all.
 *
 * All three are judged from the deals and the open positions — the connector alone — so an account where expert
 * advisors are forbidden is guarded the same way.
 *
 * - **R10 — an add is open while an earlier open leg of its pyramid is not at break-even or better** (B6: add to
 *   winners). "At break-even" is the stop at the entry or beyond it — a comparison of two prices, so it needs no
 *   instrument. A leg with no stop is not at break-even. Judged while the add is open, so it also catches a stop moved
 *   back off break-even after the add; the tick is five seconds, so an add made a moment before the earlier stop was
 *   moved fires too — it was opened onto a leg still at risk.
 * - **R11 — a leg's risk exceeds what the formula allowed it by more than one volume step** (B7). Judged once, on the
 *   tick the leg is first sized (`pyramid-view.ts`), on the entry → stop distance plus what closing the leg will cost
 *   — the addendum's "live risk", and what the lots reserve (D-421). Off without a daily budget, since the formula is made of the budget's room; a leg whose allowed
 *   risk is not known — an earlier leg was never recorded — is not judged.
 * - **R12 — a pyramid has more adds than the maximum** (B8, his setting; 2 is three legs). Read off today's opening
 *   deals, so an add that was opened and closed between two ticks still counts. Off when the setting is empty.
 */
export const r10AddBeforeBreakEven: GuardRule = {
  id: 'R10',
  judge({ facts, pyramids, fired }) {
    if (pyramids === null) return 'unavailable'
    const open = facts.positions.flatMap((position) => {
      const leg = pyramids.legs.get(positionIdOf(position))
      return leg?.state === 'leg' ? [{ position, leg }] : []
    })
    return open.flatMap(({ position, leg }) => {
      if (leg.leg_index < 2 || hasFired(fired, 'R10', position.ticket, 0)) return []
      const at_risk = open.filter((earlier) => earlier.leg.pyramid_id === leg.pyramid_id && earlier.leg.leg_index < leg.leg_index && !atBreakEven(earlier.position))
      if (at_risk.length === 0) return []
      return [{
        rule: 'R10' as const, level: 2 as const, subject: position.ticket, step: 0,
        measured: { symbol: position.symbol, volume_lots_hundredths: position.volume_lots_hundredths, leg_index: leg.leg_index, legs_at_risk: at_risk.length },
      }]
    })
  },
}

export const r11LegOverFormula: GuardRule = {
  id: 'R11',
  judge({ facts, budget, pyramids, fired }) {
    if (facts.settings.budget_bp === null) return []
    if (pyramids === null || budget === null) return 'unavailable'
    const room_minor = roomMinor(budget)

    return pyramids.fresh.flatMap((leg) => {
      if (leg.allowed_risk_minor === null || leg.risk_minor + leg.exit_minor <= leg.allowed_risk_minor + leg.step_risk_minor) return []
      if (hasFired(fired, 'R11', leg.position.ticket, 0)) return []
      const [first] = [...facts.legs, ...pyramids.fresh].filter((one) => one.pyramid_id === leg.pyramid_id && one.leg_index === 1)
      const q = first === undefined || first.allowed_risk_minor === null ? null : qHundredths({ r1_minor: first.allowed_risk_minor, room0_minor: first.room_before_minor })
      return [{
        rule: 'R11' as const, level: 2 as const, subject: leg.position.ticket, step: 0,
        measured: {
          symbol: leg.position.symbol, volume_lots_hundredths: leg.position.volume_lots_hundredths, leg_index: leg.leg_index,
          risk_minor: leg.risk_minor, exit_cost_minor: leg.exit_minor, allowed_risk_minor: leg.allowed_risk_minor, step_risk_minor: leg.step_risk_minor,
          room_before_minor: leg.room_before_minor,
          ...(budget.budget_minor === null ? {} : { budget_minor: budget.budget_minor }),
          ...(room_minor === null ? {} : { room_minor }),
          ...(q === null ? {} : { q_hundredths: q }),
        },
      }]
    })
  },
}

export const r12TooManyAdds: GuardRule = {
  id: 'R12',
  judge({ facts, figures, pyramids, fired }) {
    const max_adds = facts.settings.max_adds
    if (max_adds === null) return []
    if (pyramids === null || figures === null) return 'unavailable'

    const seen = new Set<number>()
    return figures.openings.flatMap((deal) => {
      const leg = pyramids.legs.get(deal.position_id)
      const subject = positionSubject(deal.position_id)
      if (seen.has(deal.position_id) || leg?.state !== 'leg' || leg.leg_index - 1 <= max_adds || hasFired(fired, 'R12', subject, 0)) return []
      seen.add(deal.position_id)
      return [{
        rule: 'R12' as const, level: 2 as const, subject, step: 0,
        measured: { symbol: deal.symbol, volume_lots_hundredths: deal.volume_lots_hundredths, adds: leg.leg_index - 1, max_adds },
      }]
    })
  },
}
