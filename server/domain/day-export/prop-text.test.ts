import { describe, expect, it } from 'vitest'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'

import { StoredDayFactsSchema } from '../../../shared/schemas/day-review.ts'
import { dayFacts } from '../day-review/facts.ts'
import type { DayReviewInput } from '../day-review/input.ts'
import { propFactLines } from './prop-text.ts'
import { withoutV9 } from '../../test-support/older-facts.ts'

/**
 * **The frozen prop line in the day's export** (PROP-1, D-648) — what a v6 snapshot froze, said once; an older snapshot
 * and a day with neither limit say nothing of it.
 */
const DAY = '2026-10-20'
const input = (alerts: DayReviewInput['alerts']): DayReviewInput => ({
  day: DAY, cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [],
  closedPlanIds: [], setups: [], instruments: [], aiSources: [], alerts, lock: null,
  settings: { allowed_from_minute: null, allowed_to_minute: null }, contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: NO_STAMP_INPUT, dayEnd: null,
})
const r15 = (measured: Record<string, number | string>): DayReviewInput['alerts'][number] => ({
  id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20', account_id: '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', rule: 'R15', level: 2, subject: '', step: 0,
  broker_day: DAY, broker_time: `${DAY}T00:00:05`, day: DAY, occurred_at: `${DAY}T00:30:05+03:30`, measured,
})

describe('propFactLines', () => {
  it('says the limits in force, their basis, and the most an alert saw — not measured where none did', () => {
    const facts = dayFacts(input([r15({ prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 150, prop_basis: 'balance_sod' })]))
    expect(propFactLines(facts, 'USD')).toEqual([
      '- Prop rules: open risk limit 2%, most open risk not measured; floating loss limit 1.5%, most floating loss not measured (of the balance at day start).',
    ])
  })

  it('says nothing for a day with neither limit, or for a snapshot from before v6', () => {
    const facts = dayFacts(input([]))
    expect(propFactLines(facts, 'USD')).toEqual([])
    const v5 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...withoutV9(dayFacts(input([r15({ prop_open_risk_max_bp: 200 })]))), facts_version: 5, prop: undefined, entry: undefined, ceiling: undefined })))
    expect(propFactLines(v5, 'USD')).toEqual([])
  })
})
