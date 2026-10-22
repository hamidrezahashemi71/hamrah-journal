import { describe, expect, it } from 'vitest'

import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import { DayFactsSchema, StoredDayFactsSchema } from '../../../shared/schemas/day-review.ts'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'
import { testId } from '../../test-support/fixtures.ts'
import { dayFacts, factsDiffer } from './facts.ts'
import type { DayReviewInput } from './input.ts'
import { withoutV9 } from '../../test-support/older-facts.ts'

/**
 * **The prop firm's own ceilings in the day's facts** (PROP-2, D-676; v8) — frozen from the day's R15, R30 and R31 rows,
 * never from the settings as they are now, and never recomputed: no equity is kept, so a day the guard did not watch
 * says «not measured».
 *
 * Red-proofs, each against this file alone: the breach taken from a level-3 row short of it; the ceiling left in a v7
 * snapshot's comparison — each turned a case below red. (R30's frozen-basis row carries no drawdown and no limit, so
 * leaving it in the rows read changes no figure: `risk.ts` filters it out for what it is, not for a test.)
 */
const DAY = '2026-10-27'
const input = (alerts: DayReviewInput['alerts']): DayReviewInput => ({
  day: DAY, cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [],
  closedPlanIds: [], setups: [], instruments: [], aiSources: [], alerts, lock: null,
  settings: { allowed_from_minute: null, allowed_to_minute: null }, contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: NO_STAMP_INPUT, dayEnd: null,
})
const alert = (rule: string, time: string, measured: AlertEvent['measured'], subject = ''): AlertEvent => ({
  id: testId('alert'), account_id: testId('acc'), rule, level: 3, subject, step: 0, broker_day: DAY, broker_time: `${DAY}T${time}`, day: DAY,
  occurred_at: `${DAY}T${time}+03:30`, measured,
})

const NOTHING = { daily_dd_max_bp: null, daily_basis: null, daily_peak_minor: null, total_dd_max_bp: null, total_mode: null, total_peak_minor: null, breach: null }

describe('the ceilings of the day', () => {
  it('freeze the limits from R15, the most each state row measured, and the first breach', () => {
    const facts = dayFacts(input([
      alert('R15', '00:00:05', { prop_daily_dd_max_bp: 500, prop_daily_dd_basis: 'equity_sod', prop_total_dd_max_bp: 1_200, prop_total_dd_mode: 'static' }),
      alert('R30', '00:00:20', { basis_minor: 994_950, seconds_after_midnight: 20 }, 'basis'),
      alert('R30', '14:00:00', { state: 'l3', used_minor: 40_000, limit_bp: 500, basis: 'equity_sod' }),
      alert('R31', '14:30:00', { state: 'l2', used_minor: 75_000, limit_bp: 1_200, mode: 'static' }),
      alert('R30', '15:00:00', { state: 'breach', used_minor: 51_000, limit_bp: 500, basis: 'equity_sod' }),
    ]))
    expect(DayFactsSchema.parse(facts)).toEqual(facts)
    expect(facts.ceiling).toEqual({
      daily_dd_max_bp: 500, daily_basis: 'equity_sod', daily_peak_minor: 51_000, total_dd_max_bp: 1_200, total_mode: 'static', total_peak_minor: 75_000, breach: 'R30',
    })
  })

  it('take the limit from a state row when R15 carried none, and no breach from a level 3 short of it', () => {
    expect(dayFacts(input([alert('R31', '14:30:00', { state: 'l3', used_minor: 99_000, limit_bp: 1_200, mode: 'trailing' })])).ceiling).toEqual({
      ...NOTHING, total_dd_max_bp: 1_200, total_mode: 'trailing', total_peak_minor: 99_000,
    })
  })

  it('say nothing was measured on a day the guard logged none — never a zero, never recomputed', () => {
    expect(dayFacts(input([])).ceiling).toEqual(NOTHING)
  })
})

describe('an older snapshot, and v8', () => {
  const frozen = dayFacts(input([]))

  it('is no for a v7 snapshot of a day whose ceilings it never held — and refuses a v7 snapshot that carries them', () => {
    const logged = [alert('R31', '14:30:00', { state: 'l2', used_minor: 75_000, limit_bp: 1_200 })]
    const v7 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...withoutV9(dayFacts(input(logged))), facts_version: 7, ceiling: undefined })))
    expect(v7.facts_version).toBe(7)
    expect(factsDiffer(v7, dayFacts(input(logged)))).toBe(false)
    expect(StoredDayFactsSchema.safeParse({ ...frozen, facts_version: 7 }).success).toBe(false)
  })

  it('is yes for a v8 snapshot once the ceilings logged differ from the ones frozen', () => {
    expect(factsDiffer(frozen, dayFacts(input([])))).toBe(false)
    expect(factsDiffer(frozen, dayFacts(input([alert('R31', '14:30:00', { state: 'l2', used_minor: 75_000, limit_bp: 1_200 })])))).toBe(true)
  })
})
