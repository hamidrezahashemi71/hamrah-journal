import { describe, expect, it } from 'vitest'

import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import type { BudgetStatus, GuardStatus } from '../../../shared/live-guard/status.ts'
import type { PlanBuildFacts } from '../../../shared/plan-build/facts.ts'
import type { DayContext } from '../../../shared/schemas/day-context.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../../shared/schemas/guard-settings.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { weightFor, type WeightInputs } from '../day-context/weightInputs.ts'
import { buildPlanSeed, panelLots, ruleNow, sizingInputsOf, type BuildInputs } from './buildSeed.ts'

/**
 * **Which call a plan is graded and sized from** (UX-10B, D-1019; his plan-mode rulings of 2026-11-18): a prep level's plan
 * stays on the 09:30 reference — its grade, its weight and every fallback to the rule's grade — and any other plan, one
 * built from an analysis card included, follows the call in force, an adopted re-check too.
 *
 * Red-proofs, each against this file alone: `buildPlanSeed` on the inputs as given; `sizingInputsOf` returning its inputs
 * for a prep level (the weight and the lots then read the re-check). DAY-SYMBOLS-1 (D-1222), two more: `weightFor`, then
 * `ruleNow`, reading every symbol's calls.
 */
const ACCOUNT = '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803'
const DAY = '2026-11-12'
const GOLD = { account_id: ACCOUNT, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 } as unknown as Instrument
const BUDGET: BudgetStatus = {
  budget_minor: 200_000, halved: false, used: { state: 'known', open_risk_minor: 0, used_minor: 0 },
  lock: { state: 'waiting', trigger_minor: 200_000, level_minor: 100_000, secured: { state: 'known', secured_minor: 0 } },
}
const SIZING: SizingStatus = { per_trade_minor: 100_000, rr_min_hundredths: 200, max_adds: 2, pyramids: [], lock_stops: null, commissions: {} }
const watching = { state: 'watching', account_id: ACCOUNT, budget: BUDGET, sizing: SIZING, prop: null } as unknown as GuardStatus
const SETTINGS = { ...DEFAULT_GUARD_SETTINGS, ctx_with_bp: 10_000, ctx_against_bp: 3_000, news_weight_bp: 5_000 }

const OWNER_UP: DayContext = { id: '00000000-0000-4000-8000-0000000000c1', account_id: ACCOUNT, day: DAY, context: 'UP', note: '', set_at: `${DAY}T09:40:00+03:30`, source: 'OWNER', measured_at: null, symbol: 'XAUUSD' }
const RECHECK_DOWN: DayContext = { id: '00000000-0000-4000-8000-0000000000c2', account_id: ACCOUNT, day: DAY, context: 'DOWN', note: '', set_at: `${DAY}T12:00:00+03:30`, source: 'RECHECK', measured_at: `${DAY}T12:00:00+03:30`, symbol: 'XAUUSD' }

const weights = (calls: readonly DayContext[], newsActive: readonly string[] = []): WeightInputs => ({ state: 'ready', settings: SETTINGS, newsActive, drawdownActive: false, newsLater: null, calls })
const inputs = (calls: readonly DayContext[], newsActive: readonly string[] = []): BuildInputs => ({
  accountId: ACCOUNT, settings: { ...SETTINGS, allowed_to_minute: 1_170 }, weights: weights(calls, newsActive), guard: watching, instruments: [GOLD],
})

const ANALYSIS: PlanBuildFacts = {
  symbol: 'XAUUSD', price_scale: 100, direction: 'LONG', atr_scaled: 150,
  entry: { source: 'PREV_DAY_HIGH', scaled: 417_660, low: 416_900, high: 417_660 }, refused_figure: null, candidates: [],
  proposal: null, chosen_grade: null, trigger: null, analysis_card_id: '00000000-0000-4000-8000-0000000000a1', after_trigger: null,
}
const PREP: PlanBuildFacts = {
  ...ANALYSIS, atr_scaled: null, entry: { source: 'OR_HIGH', scaled: 413_419, low: 413_419, high: 413_419 },
  after_trigger: { kind: 'OR-H', touches_48h: 2, play: 'PLAY_2', atr1_scaled: 162, atr5_scaled: 427, structural_scaled: null, levels: [], close_scaled: null },
}
const POSITION = { symbol: 'XAUUSD', direction: 'LONG', entryScaled: 417_660, stopScaled: 417_510, targetScaled: 418_260 } as const
const lots = (given: BuildInputs, grade: 'A' | 'B' | 'C' | null) => panelLots(given, { ...POSITION, grade })

describe('a prep level’s plan stays on the 09:30 call', () => {
  const adopted = inputs([OWNER_UP, RECHECK_DOWN])
  const morning = inputs([OWNER_UP])

  it('takes the grade of his call, not of what he adopted later', () => {
    expect(buildPlanSeed(PREP, 'LONG', adopted, '').seed.grade).toBe(buildPlanSeed(PREP, 'LONG', morning, '').seed.grade)
    expect(buildPlanSeed(PREP, 'LONG', adopted, '').seed.plan_sources?.grade).toEqual(buildPlanSeed(PREP, 'LONG', morning, '').seed.plan_sources?.grade)
  })

  it('sizes by that call too — a grade cleared falls back to the 09:30 rule, never the re-check’s', () => {
    const reference = sizingInputsOf(adopted, true)
    expect(lots(reference, null)).toBe(lots(morning, null))
    expect(lots(reference, 'A')).toBe(lots(morning, 'A'))
    expect(lots(reference, null)).not.toBe(lots(adopted, null))
  })

  it('with news near, its grade C weighs the news alone — not the lesser of news and against', () => {
    const news = inputs([OWNER_UP, RECHECK_DOWN], ['USD'])
    const size = { direction: 'LONG', symbol: 'XAUUSD', drawdown: 'in-limit', grade: 'C' } as const
    expect(weightFor(sizingInputsOf(news, true).weights, size)?.grade_bp).toBe(SETTINGS.news_weight_bp)
    expect(weightFor(news.weights, size)?.grade_bp).toBe(SETTINGS.ctx_against_bp)
  })

  it('on a day whose only call is a re-check: no grade, and a weight of 1.00', () => {
    const only = inputs([RECHECK_DOWN])
    expect(buildPlanSeed(PREP, 'LONG', only, '').seed.grade).toBeNull()
    expect(weightFor(sizingInputsOf(only, true).weights, { direction: 'LONG', symbol: 'XAUUSD', drawdown: 'in-limit' })?.applied_bp).toBe(10_000)
  })
})

describe('any other plan follows the call in force', () => {
  it('a plan built from an analysis card is graded and sized by what he adopted', () => {
    const adopted = buildPlanSeed(ANALYSIS, 'LONG', inputs([OWNER_UP, RECHECK_DOWN]), '').seed
    const asIfCalled = buildPlanSeed(ANALYSIS, 'LONG', inputs([{ ...RECHECK_DOWN, source: 'OWNER', measured_at: null }]), '').seed
    expect(adopted.grade).toBe(asIfCalled.grade)
    expect(adopted.volume_lots_hundredths).toBe(asIfCalled.volume_lots_hundredths)
    expect(adopted.grade).not.toBe(buildPlanSeed(ANALYSIS, 'LONG', inputs([OWNER_UP]), '').seed.grade)
  })

  it('leaves the inputs as they were', () => {
    const given = inputs([OWNER_UP, RECHECK_DOWN])
    expect(sizingInputsOf(given, false)).toBe(given)
  })
})

/**
 * **A size and a grade follow their own symbol's call** (DAY-SYMBOLS-1, D-1222): gold up, the index down, made in either
 * order. By his weights here a long with its structure is 1.00 and one against it 0.30.
 */
describe('each symbol by its own call', () => {
  const INDEX_DOWN: DayContext = { ...OWNER_UP, id: '00000000-0000-4000-8000-0000000000c3', symbol: 'US500', context: 'DOWN', set_at: `${DAY}T09:41:00+03:30` }
  const INDEX_FIRST: DayContext = { ...INDEX_DOWN, set_at: `${DAY}T09:39:00+03:30` }
  const weigh = (calls: readonly DayContext[], symbol: string) => weightFor(weights(calls), { direction: 'LONG', symbol, drawdown: 'in-limit' })

  it.each([['made after gold’s', [OWNER_UP, INDEX_DOWN]], ['made before gold’s', [INDEX_FIRST, OWNER_UP]]] as const)('the index’s call %s: a gold long weighs 1.00, an index long 0.30', (_label, calls) => {
    expect(weigh(calls, 'XAUUSD')).toMatchObject({ applied_bp: 10_000 })
    expect(weigh(calls, 'US500')).toMatchObject({ applied_bp: 3_000 })
  })

  it('a symbol with no call is unset, though another has one — and a call from before the symbols is every symbol’s', () => {
    expect(weigh([INDEX_DOWN], 'XAUUSD')).toEqual(weigh([], 'XAUUSD'))
    expect(weigh([{ ...INDEX_DOWN, symbol: null }], 'XAUUSD')).toMatchObject({ applied_bp: 3_000 })
  })

  it('the rule’s grade — a typed plan’s, a built one’s — is by the same call as its size', () => {
    const calls = weights([OWNER_UP, INDEX_DOWN])
    expect(ruleNow(calls, { symbol: 'XAUUSD', direction: 'LONG' })).toMatchObject({ alignment: 'WITH', grade: { rule: 'A' } })
    expect(ruleNow(calls, { symbol: 'US500', direction: 'LONG' })).toMatchObject({ alignment: 'AGAINST', grade: { rule: 'C' } })
  })

  it('a gold plan built after a call on the index is the one built without it — its grade and its lots', () => {
    expect(buildPlanSeed(ANALYSIS, 'LONG', inputs([OWNER_UP, INDEX_DOWN]), '').seed).toEqual(buildPlanSeed(ANALYSIS, 'LONG', inputs([OWNER_UP]), '').seed)
  })
})
