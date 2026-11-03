import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import { DayFactsSchema, StoredDayFactsSchema } from '../../../shared/schemas/day-review.ts'
import type { FindingKey, SurviveState } from '../../../shared/schemas/survive.ts'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'
import { makeTradeCard, testId } from '../../test-support/fixtures.ts'
import { dayFacts, factsDiffer } from './facts.ts'
import { isTrade, type DayReviewInput } from './input.ts'

/**
 * v11 (SURVIVE-1, D-780): «فردا» at the day's entries, from the state the guard froze on each leg, and «قوانین» as
 * Settings stood at the review. The broker runs at UTC+3.
 *
 * Red-proofs, each against this file alone: a trade with no frozen state counted as «بله»; the findings compared, so a
 * setting fixed later marks the review changed; v11's block not read away for a v10 snapshot — each turned a case red.
 */
const ACCOUNT = testId('account')
const DAY = '2026-10-27'
const instantOf = (broker: string): string => new Date(Date.parse(`${broker}Z`) - 180 * 60_000).toISOString()
const trade = (broker: string, position: string | null): Card =>
  makeTradeCard(ACCOUNT, { day: DAY, mt5_broker_time: broker, occurred_at: instantOf(broker), mt5_position_ticket: position })

const input = (cards: Card[], survive: ReadonlyMap<string, SurviveState | null>, ruleFindings?: FindingKey[]): DayReviewInput => ({
  day: DAY, cards, settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
  setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null },
  contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {},
  stamps: { ...NO_STAMP_INPUT, trades: cards.filter(isTrade), survive },
  dayEnd: null,
  ...(ruleFindings === undefined ? {} : { ruleFindings }),
})

const DAY_OF_FOUR = [trade('2026-10-27T10:00:00', 'POSITION:1'), trade('2026-10-27T11:00:00', 'POSITION:2'), trade('2026-10-27T12:00:00', 'POSITION:3'), trade('2026-10-27T13:00:00', null)]
const FROZEN = new Map<string, SurviveState | null>([['POSITION:1', 'yes'], ['POSITION:2', 'at_risk'], ['POSITION:3', null]])

describe('«فردا» at the day’s entries', () => {
  it('counts each state the guard froze, and the trades with none apart — out of the same n as entry', () => {
    const facts = dayFacts(input(DAY_OF_FOUR, FROZEN, []))
    expect(DayFactsSchema.parse(facts)).toEqual(facts)
    expect(facts.survive).toEqual({ entries: { n: 4, yes_n: 1, at_risk_n: 1, no_n: 0, unknown_n: 0, unrecorded_n: 2 }, rule_findings: [] })
    expect(facts.survive.entries.n).toBe(facts.entry.n)
  })
})

describe('«قوانین» at the review', () => {
  it('keeps the open findings’ keys; none read is null, never «سازگار»', () => {
    expect(dayFacts(input(DAY_OF_FOUR, FROZEN, ['a', 'e'])).survive.rule_findings).toEqual(['a', 'e'])
    expect(dayFacts(input(DAY_OF_FOUR, FROZEN)).survive.rule_findings).toBeNull()
  })

  it('a setting fixed after the review does not mark the day changed — it is his Settings, not his day', () => {
    const frozen = dayFacts(input(DAY_OF_FOUR, FROZEN, ['a']))
    expect(factsDiffer(frozen, dayFacts(input(DAY_OF_FOUR, FROZEN, [])))).toBe(false)
    expect(factsDiffer(frozen, dayFacts(input(DAY_OF_FOUR, new Map([['POSITION:1', 'no']]), ['a'])))).toBe(true)
  })
})

describe('a v10 snapshot', () => {
  it('is not changed by v11’s block — and v10 refuses facts carrying it', () => {
    const v11 = dayFacts(input(DAY_OF_FOUR, FROZEN, []))
    const v10 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...v11, facts_version: 10, survive: undefined, waiting: undefined, tips: undefined })))
    expect(v10.facts_version).toBe(10)
    expect(factsDiffer(v10, dayFacts(input(DAY_OF_FOUR, new Map(), ['a'])))).toBe(false)
    expect(StoredDayFactsSchema.safeParse({ ...v11, facts_version: 10 }).success).toBe(false)
  })
})
