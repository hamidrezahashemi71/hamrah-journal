import { describe, expect, it } from 'vitest'

import type { Ceiling } from '../../../shared/live-guard/ceiling.ts'
import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus, GuardStatus } from '../../../shared/live-guard/status.ts'
import type { PackLevel, PlanBuildFacts } from '../../../shared/plan-build/facts.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../../shared/schemas/guard-settings.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { WeightInputs } from '../day-context/weightInputs.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import { buildPlanSeed, panelLots, withPrepPlay, type BuildInputs } from './buildSeed.ts'

/**
 * **A whole plan from one press** (PLAN-3 item 2, D-836, D-837): the seed carries every figure the pack or a named formula
 * gives, the panel's lots at the grade's weight, the rule's grade, its derivation and its rules — and nothing Claude
 * wrote but the side.
 *
 * Red-proofs, each against this file alone: `buildPlanSeed` sizing at weight 1.00 instead of the grade's; the rules
 * built for TREND on a range day — each turned a case below red.
 */
const ACCOUNT = '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803'
const GOLD = { account_id: ACCOUNT, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 } as unknown as Instrument
const PACK: PackLevel[] = [
  { source: 'PREV_DAY_HIGH', n: null, level: 417_660, low: 416_900, high: 417_660 },
  { source: 'SESSION_HIGH', n: null, level: 416_500, low: 415_800, high: 416_500 },
]
const FACTS: PlanBuildFacts = {
  symbol: 'XAUUSD', price_scale: 100, direction: 'SHORT', atr_scaled: 150,
  entry: { source: 'PREV_DAY_HIGH', scaled: 417_660, low: 416_900, high: 417_660 }, refused_figure: null, candidates: PACK,
  proposal: { grade: 'A', why: 'روز رنج است.' }, chosen_grade: null, trigger: 'کندل نزولی M5', analysis_card_id: '00000000-0000-4000-8000-0000000000a1',
  after_trigger: null,
}
const BUDGET: BudgetStatus = {
  budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 },
  lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 0 } },
}
const SIZING: SizingStatus = { per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {} }
const watching = { state: 'watching', account_id: ACCOUNT, budget: BUDGET, sizing: SIZING, prop: null } as unknown as GuardStatus
const RANGE_DAY: WeightInputs = {
  state: 'ready', settings: DEFAULT_GUARD_SETTINGS, newsActive: [], drawdownActive: false, newsLater: null,
  calls: [{ id: '00000000-0000-4000-8000-0000000000c1', account_id: ACCOUNT, day: '2026-10-30', symbol: 'XAUUSD', context: 'RANGE', note: null, set_at: '2026-10-30T09:00:00+03:30' }],
} as unknown as WeightInputs
const inputs = (more: Partial<BuildInputs> = {}): BuildInputs => ({
  accountId: ACCOUNT, settings: { ...DEFAULT_GUARD_SETTINGS, allowed_to_minute: 1_170 }, weights: RANGE_DAY, guard: watching, instruments: [GOLD], ...more,
})

describe('buildPlanSeed', () => {
  it('fills every blank: the level, the stop 1 ATR past it, the next level, the panel’s lots at B, the rule’s grade and the rules', () => {
    const { seed } = buildPlanSeed(FACTS, 'SHORT', inputs(), 'trigger')
    expect(seed).toMatchObject({
      symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 417_660, stop_price_scaled: 417_810, target_price_scaled: 416_500,
      // 1,000.00 allowed × B's 0.75 over a 1.50 stop, at 100.00 a lot per 1.00: floor(750 / 150) = 5.00 → 5.00 lot.
      volume_lots_hundredths: 500,
      grade: 'B', body: 'trigger', analysis_card_id: FACTS.analysis_card_id,
      invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 417_660, at_1r_action: 'BREAKEVEN', leg2_condition: 'NONE', exit_by_minute: 1_170,
    })
    expect(seed.plan_sources).toMatchObject({ family: 'BLSH', atr_scaled: 150, lots_hundredths: 500, grade: { rule: 'B', reason: 'RANGE' }, proposal: FACTS.proposal })
    expect(seed).not.toHaveProperty('risk_pct_bp') // the form works out what the lots risk
  })

  it('takes nothing of Claude’s but the side: a long through the same level is TREND with a measured move', () => {
    const { seed } = buildPlanSeed(FACTS, 'LONG', inputs({ weights: { ...RANGE_DAY, calls: [] } as unknown as WeightInputs }), '')
    expect(seed).toMatchObject({ stop_price_scaled: 417_510, target_price_scaled: 2 * 417_660 - 416_500, grade: null })
  })

  // UX-8 A1 (D-977): the entry box is empty too — the text holds the approximate figures; the level stays the derivation's.
  it('builds a prep level’s plan (PREP-1, R1; UX-8 A1): the rules, and no figure in a box — no entry, stop, target or lots', () => {
    const prep: PlanBuildFacts = {
      ...FACTS, atr_scaled: null, candidates: [], proposal: null, trigger: null, entry: { source: 'OR_HIGH', scaled: 413_419, low: 413_419, high: 413_419 },
      after_trigger: { kind: 'OR-H', touches_48h: 2, play: 'PLAY_2', atr1_scaled: 162, atr5_scaled: 427, structural_scaled: null, levels: [], close_scaled: null },
    }
    const { seed, derivation } = buildPlanSeed(prep, 'SHORT', inputs(), 'OR-H 4134.19')
    expect(seed).toMatchObject({
      direction: 'SHORT', entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, grade: 'B', body: 'OR-H 4134.19',
      invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 413_419, at_1r_action: 'BREAKEVEN', leg2_condition: 'NONE',
    })
    expect(seed).not.toHaveProperty('volume_lots_hundredths')
    expect(seed.plan_sources).toMatchObject({ level: { source: 'OR_HIGH', scaled: 413_419 }, structure_scaled: 413_419, stop: null, target: null, atr_scaled: null })
    expect(derivation.gaps).toEqual({ entry: null, stop: 'AFTER_TRIGGER', target: 'AFTER_TRIGGER' })
    // UX-8 A2 (review N1): the seed asks for the trigger lock — the server can refuse a wrong one, never add a missing one.
    expect(seed.trigger_required).toBe(1)
    expect(buildPlanSeed(FACTS, 'LONG', inputs(), '').seed).not.toHaveProperty('trigger_required')
  })

  it('leaves the lots to the form when the guard does not watch this account', () => {
    const { seed } = buildPlanSeed(FACTS, 'SHORT', inputs({ guard: null }), '')
    expect(seed).not.toHaveProperty('volume_lots_hundredths')
    expect(seed.plan_sources?.lots_hundredths).toBeNull()
  })
})

/**
 * **A prep level's plan opens with the day's play** (PLAY-1A; his Q4, D-992) — and no other plan does. Red-proof,
 * against this file alone: the play given to a plan made from an #analysis.
 */
describe('withPrepPlay', () => {
  const setup = (id: string, name: string, day_context: 'TREND' | 'RANGE' | null): Setup => ({
    id, name, version: '1', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context, retired_at: null, created_at: '2026-11-13T08:00:00Z', updated_at: '2026-11-13T08:00:00Z', checklist: [],
  })
  const SETUPS = [setup('p1', 'PLAY-1', 'TREND'), setup('p2', 'PLAY-2', 'RANGE'), setup('t3', 'T-3ID', null)]
  const prep = (play: 'PLAY_1' | 'PLAY_2'): PlanBuildFacts => ({
    ...FACTS, after_trigger: { kind: 'OR-H', touches_48h: 2, play, atr1_scaled: 162, atr5_scaled: 427, structural_scaled: null, levels: [], close_scaled: null },
  })

  it('presses the setup marked for the prep’s day: PLAY_1 a trend day’s, PLAY_2 a range day’s', () => {
    expect(withPrepPlay({ body: 'x' }, prep('PLAY_1'), SETUPS)).toEqual({ body: 'x', setup_id: 'p1' })
    expect(withPrepPlay({ body: 'x' }, prep('PLAY_2'), SETUPS)).toEqual({ body: 'x', setup_id: 'p2' })
  })

  it('presses nothing on a plan not made from a prep level, or when no setup carries the day’s mark — the form asks', () => {
    expect(withPrepPlay({ body: 'x' }, FACTS, SETUPS)).toEqual({ body: 'x' })
    expect(withPrepPlay({ body: 'x' }, prep('PLAY_2'), SETUPS.filter((one) => one.id !== 'p2'))).toEqual({ body: 'x' })
  })
})

describe('panelLots — the panel’s own answer, at the grade’s weight', () => {
  const plan = { symbol: 'XAUUSD', direction: 'SHORT' as const, entryScaled: 417_660, stopScaled: 417_810, targetScaled: 416_500 }
  it.each([['A', 666], ['B', 500], ['C', 333]] as const)('grade %s sizes %d hundredths', (grade, lots) => {
    expect(panelLots(inputs(), { ...plan, grade })).toBe(lots)
  })
  it('sizes nothing for another account’s guard', () => {
    expect(panelLots(inputs({ guard: { ...watching, account_id: '00000000-0000-4000-8000-000000000999' } as GuardStatus }), { ...plan, grade: 'A' })).toBeNull()
  })
})

/** SIZE-CEIL-1 (D-1256): the panel's 5.00 lots risk 750.00 here. Red-proof: `panelLots` answering without the ceiling. */
describe('the panel’s lots under the ceiling of a new plan', () => {
  const under = (ceiling: Partial<Ceiling>): GuardStatus => ({ ...watching, ceilings: { day_losses: [], closes_without_card: 0, day_stop_at: null, symbols: [{ symbol: 'XAUUSD', state: 'SIZED', money_minor: null, bp: 50, limit: 'FRAME', no_plan: null, unknown: null, week_r_hundredths: null, ...ceiling }] } } as GuardStatus)
  const built = (ceiling: Partial<Ceiling>) => buildPlanSeed(FACTS, 'SHORT', inputs({ guard: under(ceiling) }), '').seed

  it('stay as they are at the ceiling and below it: the ceiling raises nothing', () => {
    expect(built({ money_minor: 75_000 }).volume_lots_hundredths).toBe(500)
    expect(built({ money_minor: 90_000 }).volume_lots_hundredths).toBe(500)
  })

  it('are left out above it, and with no new plan — the form opens at the ceiling or empty, and no source is claimed', () => {
    for (const ceiling of [{ money_minor: 74_999 }, { state: 'NO_PLAN', no_plan: 'DAY_STOP', money_minor: 90_000 }] as const) {
      expect(built(ceiling)).not.toHaveProperty('volume_lots_hundredths')
      expect(built(ceiling).plan_sources?.lots_hundredths).toBeNull()
    }
  })

  it('stay as they are while the ceiling is not known', () => {
    expect(built({ state: 'UNKNOWN', unknown: 'NO_FRAME' }).volume_lots_hundredths).toBe(500)
  })
})
