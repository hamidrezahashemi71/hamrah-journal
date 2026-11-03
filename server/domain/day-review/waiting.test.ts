import { describe, expect, it } from 'vitest'

import { DayFactsSchema, StoredDayFactsSchema } from '../../../shared/schemas/day-review.ts'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'
import { dayFacts, factsDiffer } from './facts.ts'
import type { DayReviewInput } from './input.ts'

/**
 * v12 (WAIT-1, D-790): «کارهای انتظار انجام‌شده: 3 (40 دقیقه)» — the waiting-list tasks done on the day, as read; not read
 * is null, never «0». An older snapshot never held it, so a task done later does not mark that review changed.
 *
 * Red-proofs, each against this file alone: an absent read frozen as `{ done_n: 0, minutes: 0 }`; v12's block not read
 * away for a v11 snapshot — each turned a case red.
 */
const DAY = '2026-10-28'
const input = (waiting?: { done_n: number; minutes: number }): DayReviewInput => ({
  day: DAY, cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
  setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null },
  contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: NO_STAMP_INPUT, dayEnd: null,
  ...(waiting === undefined ? {} : { waiting }),
})

describe('the waiting list in the day’s facts', () => {
  it('freezes the tasks done and their minutes, as read', () => {
    const facts = dayFacts(input({ done_n: 3, minutes: 40 }))
    expect(facts.waiting).toEqual({ done_n: 3, minutes: 40 })
    expect(DayFactsSchema.parse(facts).facts_version).toBe(13)
  })

  it('says null when it was not read — never none', () => {
    expect(dayFacts(input()).waiting).toBeNull()
    expect(dayFacts(input({ done_n: 0, minutes: 0 })).waiting).toEqual({ done_n: 0, minutes: 0 })
  })

  it('marks the review changed when a task is done after it, on a v12 snapshot', () => {
    expect(factsDiffer(dayFacts(input({ done_n: 1, minutes: 10 })), dayFacts(input({ done_n: 2, minutes: 25 })))).toBe(true)
  })
})

describe('a v11 snapshot', () => {
  it('is not changed by v12’s block — and v11 refuses facts carrying it', () => {
    const v12 = dayFacts(input({ done_n: 1, minutes: 10 }))
    const v11 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...v12, facts_version: 11, waiting: undefined, tips: undefined })))
    expect(v11.facts_version).toBe(11)
    expect(factsDiffer(v11, dayFacts(input({ done_n: 4, minutes: 60 })))).toBe(false)
    expect(StoredDayFactsSchema.safeParse({ ...v12, facts_version: 11 }).success).toBe(false)
  })
})
