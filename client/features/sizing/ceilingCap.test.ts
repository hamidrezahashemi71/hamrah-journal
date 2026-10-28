import { describe, expect, it } from 'vitest'

import type { PropFigures } from '../../../shared/live-guard/prop.ts'
import type { PropDrawdown } from '../../../shared/live-guard/prop-drawdown.ts'
import type { BudgetStatus } from '../../../shared/live-guard/status.ts'
import { sizingAnswer, type SizingInput } from './sizingAnswer.ts'

/**
 * **The firm's ceilings cap the lots, and the tightest of the three caps names itself** (PROP-2, D-678) — on
 * `sizingAnswer.test.ts`' account: 100,000.00 at day start, 1,000.00 allowed for a first leg, so a 10.00 stop sizes
 * 1.00 lot on its own; a room of R holds R ÷ 1,000.00 lot at that stop (no commission read for the symbol).
 *
 * Red-proofs, each against this file alone: the first cap taken instead of the tightest; the binding cap left unnamed
 * (the open-risk limit always said); a ceiling with no room left not a reason; an unknown room sized as nothing left —
 * each turned a case below red.
 */
const GOLD = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const BUDGET: BudgetStatus = {
  budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 },
  lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 0 } },
}

const ceiling = (room: number | null, base = 10_000_000, limit_bp = 500) =>
  ({ limit_bp, base_minor: base, limit_minor: (limit_bp * base) / 10_000, used_minor: 0, room_minor: room })
const drawdownOf = (daily: number | null | 'unknown', total: number | null): PropDrawdown => ({
  daily: daily === null ? null : {
    limit_bp: 500, setting: 'equity_sod', freeze: null,
    ...(daily === 'unknown'
      ? { basis: { state: 'unknown', reason: 'carried-over' }, ceiling: null }
      : { basis: { state: 'known', basis_minor: 10_000_000, from: 'balance' }, ceiling: ceiling(daily) }),
  },
  total: total === null ? null : { mode: 'static', ...ceiling(total, 10_000_000, 1_200) },
})
const openRiskOf = (open_risk_minor: number): PropFigures => ({
  basis: 'balance_sod', basis_minor: 10_000_000, floating: null, floating_minor: 0,
  open_risk: { limit_bp: 200, limit_minor: 200_000, used: { state: 'known', open_risk_minor } },
})

const ask = (more: Partial<SizingInput> = {}) => sizingAnswer({
  budget: BUDGET, sizing: { per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {} },
  symbol: 'XAUUSD', direction: 'LONG', instrument: GOLD, entryScaled: 415_000, stopScaled: 414_000, targetScaled: null,
  fixedExitPlan: false, setupRrMinHundredths: null, weightBp: 10_000, prop: null, ...more,
})

describe('the tightest cap', () => {
  it('is the daily drawdown’s when its room holds the fewest lots, and it is named', () => {
    expect(ask({ propDrawdown: drawdownOf(30_000, 50_000), prop: openRiskOf(150_000) })).toMatchObject({
      blocked: [],
      size: { state: 'sized', volume_lots_hundredths: 30, risk_minor: 30_000 },
      ceiling_cap: { binding: { key: 'daily-dd', room_minor: 30_000, volume_lots_hundredths: 30 }, unknown: [], full: [] },
    })
  })

  it('is the total drawdown’s, or PROP-1’s open-risk limit’s, when that one holds fewer', () => {
    expect(ask({ propDrawdown: drawdownOf(60_000, 25_000) })).toMatchObject({
      size: { volume_lots_hundredths: 25 }, ceiling_cap: { binding: { key: 'total-dd', volume_lots_hundredths: 25 } },
    })
    expect(ask({ propDrawdown: drawdownOf(60_000, 50_000), prop: openRiskOf(180_000) })).toMatchObject({
      size: { volume_lots_hundredths: 20 },
      open_risk_cap: { room_minor: 20_000, volume_lots_hundredths: 20 },
      ceiling_cap: { binding: { key: 'open-risk', volume_lots_hundredths: 20 } },
    })
  })

  it('leaves the leg its own size when every room holds more', () => {
    expect(ask({ propDrawdown: drawdownOf(500_000, 1_200_000) })).toMatchObject({ size: { volume_lots_hundredths: 100 } })
  })

  it('is the least room while no stop is typed', () => {
    expect(ask({ propDrawdown: drawdownOf(60_000, 25_000), stopScaled: null }).ceiling_cap?.binding).toEqual({ key: 'total-dd', room_minor: 25_000, volume_lots_hundredths: null })
  })
})

describe('a ceiling that leaves no room, or whose room is unknown', () => {
  it('says an entry is not possible under it — and sizes nothing', () => {
    const full = ask({ propDrawdown: drawdownOf(0, 50_000) })
    expect(full.blocked).toEqual(['daily-dd-full'])
    expect(full.size).toEqual({ state: 'waiting' })
    expect(ask({ propDrawdown: drawdownOf(60_000, 500) }).blocked).toEqual(['total-dd-full'])
  })

  it('caps nothing with its room unknown, and says so — never sized as nothing left', () => {
    expect(ask({ propDrawdown: drawdownOf('unknown', 50_000) })).toMatchObject({
      blocked: [], size: { volume_lots_hundredths: 50 }, ceiling_cap: { binding: { key: 'total-dd' }, unknown: ['daily-dd'] },
    })
    expect(ask({ propDrawdown: drawdownOf(null, null) }).ceiling_cap).toBeUndefined()
    expect(ask().ceiling_cap).toBeUndefined()
  })
})

/**
 * **R32, the fourth cap** (SURVIVE-1, D-777): the survival risk per trade in money of the day's start balance. His
 * account's figures, on this one: 0.73 % of 100,000.00 is 730.00 — 0.73 lot at a 10.00 stop.
 *
 * Red-proofs, each against this file alone: R32 left out of the caps; its room said as "full" when it holds no lot;
 * the early return kept for an account with R32 and no ceiling — each turned a case below red.
 */
describe('R32, the survival cap', () => {
  const R32 = { bp: 73, dd_r_hundredths: 1_100, safety_hundredths: 150, total_bp: 1_200, room_minor: 73_000 }
  const withSurvival = (survival: typeof R32 | null) =>
    ({ sizing: { per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {}, survival } })

  it('binds and names itself when it is the tightest — with no ceiling set at all', () => {
    expect(ask(withSurvival(R32))).toMatchObject({
      blocked: [],
      size: { state: 'sized', volume_lots_hundredths: 73, risk_minor: 73_000 },
      ceiling_cap: { binding: { key: 'survival', room_minor: 73_000, volume_lots_hundredths: 73 }, unknown: [], full: [] },
    })
  })

  it('gives way to a ceiling with less room, and is never "full"', () => {
    expect(ask({ ...withSurvival(R32), propDrawdown: drawdownOf(30_000, null) }).ceiling_cap?.binding).toMatchObject({ key: 'daily-dd', volume_lots_hundredths: 30 })
    expect(ask(withSurvival({ ...R32, room_minor: 500 }))).toMatchObject({ blocked: [], ceiling_cap: { binding: { key: 'survival', volume_lots_hundredths: 0 }, full: [] } })
  })

  it('says nothing while R32 is off', () => {
    expect(ask(withSurvival(null)).ceiling_cap).toBeUndefined()
  })
})
