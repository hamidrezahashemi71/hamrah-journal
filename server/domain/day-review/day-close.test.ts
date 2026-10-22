import { describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { StoredDayFactsSchema } from '../../../shared/schemas/day-review.ts'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'
import { makeCardOfKind, makeResultCard, testId } from '../../test-support/fixtures.ts'
import { withoutV9 } from '../../test-support/older-facts.ts'
import { dayFacts, factsDiffer } from './facts.ts'
import type { DayReviewInput } from './input.ts'

/**
 * **How the day closed, in its facts** (GREEN-3, D-688): the missed setups and their verdicts, the results by why they
 * were closed, and «پایان روز» — and a review frozen before v9 that a later «از دست رفت» does not mark changed.
 *
 * Red-proofs, each against this file alone: a missed plan read as `open` in v9; MetaTrader's reason read over his;
 * BE_STOP left out of «طبق قانون»; the `< 9` branch left out of `factsDiffer`.
 */
const ACCOUNT = testId('account')
const DAY = '2026-10-21'

const input = (over: Partial<DayReviewInput> = {}): DayReviewInput => ({
  day: DAY, cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [],
  closedPlanIds: [], setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null },
  contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: NO_STAMP_INPUT, dayEnd: null, ...over,
})
const plan = (over: Partial<Card> = {}): Card => makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, ...over })
const missed = (outcome: Card['hypo_outcome']): Card =>
  plan({ missed_at: `${DAY}T07:05:00.000Z`, hypo_outcome: outcome, hypo_at: outcome === null ? null : `${DAY}T07:20:00.000Z` })
const result = (over: Partial<Card>): Card => makeResultCard(ACCOUNT, { day: DAY, ...over })

describe('the missed setups', () => {
  it('counts each verdict, the unread apart — «۲ — ۱ به هدف، ۱ نامعلوم»', () => {
    const facts = dayFacts(input({ cards: [missed('TARGET'), missed('AMBIGUOUS'), missed(null), plan()] }))
    expect(facts.missed).toMatchObject({ n: 3, target_n: 1, stop_n: 0, neither_n: 0, ambiguous_n: 1, unread_n: 1 })
    expect(facts.missed.rows.map((row) => row.outcome)).toEqual(['TARGET', 'AMBIGUOUS', null])
  })

  /** `data-integrity-reviewer` (GREEN-3) #1: one review never calls a plan both missed and filled. */
  it('does not count a plan marked missed whose trade was then recorded — it filled', () => {
    const marked = missed('TARGET')
    const taken = makeCardOfKind(ACCOUNT, CARD_KINDS.TRADE, { day: DAY, from_plan_card_id: marked.id })
    const facts = dayFacts(input({ cards: [marked], recorded: [taken] }))
    expect([facts.missed.n, facts.plans.missed_n, facts.plans.filled_n]).toEqual([0, 0, 1])
  })

  it('reads a missed plan as `missed` in the plans, never `open`', () => {
    const facts = dayFacts(input({ cards: [missed(null), plan()] }))
    expect([facts.plans.open_n, facts.plans.missed_n]).toEqual([1, 1])
    expect(facts.plans.rows.map((row) => row.state)).toEqual(['missed', 'open'])
  })
})

describe('the exits', () => {
  it('counts by his reason over MetaTrader’s, and sums «طبق قانون» and «احساسی» as the brief does', () => {
    const cards = [
      result({ exit_why: 'FEAR', exit_reason: 'OTHER' }),
      result({ exit_why: 'BE_STOP', exit_reason: 'STOP' }),
      result({ exit_why: null, exit_reason: 'TARGET' }),
      result({ exit_why: 'RULE_SIGNAL' }),
      result({ exit_why: 'TIME_STOP' }),
      result({ exit_why: 'NEWS' }),
      result({ exit_reason: null }),
    ]
    expect(dayFacts(input({ cards })).exits).toEqual({
      n: 7,
      by_reason: [{ reason: 'TARGET', n: 1 }, { reason: 'BE_STOP', n: 1 }, { reason: 'RULE_SIGNAL', n: 1 }, { reason: 'TIME_STOP', n: 1 }, { reason: 'NEWS', n: 1 }, { reason: 'FEAR', n: 1 }],
      unread_n: 1,
      by_rule_n: 4,
      emotional_n: 1,
    })
  })
})

describe('the day’s end', () => {
  it('is how he ended it, or null', () => {
    const dayEnd = { id: testId('end'), account_id: ACCOUNT, broker_day: DAY, ended_at: `${DAY}T08:00:00.000Z`, ended_by: 'TWO_TRADES' as const, end_note: null }
    expect(dayFacts(input({ dayEnd })).day_end).toEqual({ ended_by: 'TWO_TRADES', at: `${DAY}T08:00:00.000Z`, note: null })
    expect(dayFacts(input()).day_end).toBeNull()
  })
})

describe('an older snapshot, and v9', () => {
  it('is no for a v8 snapshot of a day whose plan he has marked missed since', () => {
    const open = plan()
    const v8 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...withoutV9(dayFacts(input({ cards: [open] }))), facts_version: 8 })))
    expect(v8.facts_version).toBe(8)
    expect(factsDiffer(v8, dayFacts(input({ cards: [{ ...open, missed_at: `${DAY}T07:05:00.000Z` }] })))).toBe(false)
  })

  it('is yes for a v9 snapshot once a plan is marked missed, a verdict read or the day ended', () => {
    const open = plan()
    const frozen = dayFacts(input({ cards: [open] }))
    expect(factsDiffer(frozen, dayFacts(input({ cards: [open] })))).toBe(false)
    expect(factsDiffer(frozen, dayFacts(input({ cards: [{ ...open, missed_at: `${DAY}T07:05:00.000Z` }] })))).toBe(true)
    expect(factsDiffer(frozen, dayFacts(input({ cards: [open], dayEnd: { id: testId('end'), account_id: ACCOUNT, broker_day: DAY, ended_at: `${DAY}T08:00:00.000Z`, ended_by: 'MANUAL', end_note: null } })))).toBe(true)
  })

  it('refuses a v8 snapshot that carries v9’s blocks', () => {
    expect(StoredDayFactsSchema.safeParse({ ...dayFacts(input()), facts_version: 8 }).success).toBe(false)
  })
})
