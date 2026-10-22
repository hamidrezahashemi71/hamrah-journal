import { describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { DayFactsSchema, StoredDayFactsSchema } from '../../../shared/schemas/day-review.ts'
import { NO_STAMP_INPUT, type StampInput } from '../../../shared/trade-stamps/stamps.ts'
import { makeCardOfKind, makeResultCard, makeTradeCard, testId } from '../../test-support/fixtures.ts'
import { lowerMedian } from './entry.ts'
import { dayFacts, factsDiffer } from './facts.ts'
import { isTrade, type DayReviewInput } from './input.ts'
import { withoutV9 } from '../../test-support/older-facts.ts'

/**
 * v7's `entry` (GREEN-1, D-658): the day's trades' stamps, counted. The broker runs at UTC+3: broker 15:21 is 12:21Z.
 */
const ACCOUNT = testId('account')
const DAY = '2026-10-20'
const instantOf = (broker: string): string => new Date(Date.parse(`${broker}Z`) - 180 * 60_000).toISOString()

const trade = (broker: string, over: Partial<Card> = {}): Card =>
  makeTradeCard(ACCOUNT, { day: DAY, mt5_broker_time: broker, occurred_at: instantOf(broker), ...over })
const plan = (broker: string): Card => makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, occurred_at: instantOf(broker) })
const loss = (settles: Card, broker: string): Card =>
  makeResultCard(ACCOUNT, { day: DAY, settles_card_id: settles.id, mt5_broker_time: broker, occurred_at: instantOf(broker), loss_minor: 500 })

/** A day whose cards are `cards`, stamped from those same cards — as `readStampInput` reads them. */
const input = (cards: Card[], over: Partial<StampInput> = {}): DayReviewInput => ({
  day: DAY, cards, settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
  setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null },
  contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {},
  stamps: { ...NO_STAMP_INPUT, trades: cards.filter(isTrade), ...over },
  dayEnd: null,
})

describe('the lower median', () => {
  it.each([[[], null], [[6], 6], [[4, 11], 4], [[4, 6, 11], 6], [[4, 6, 11, 40], 6]])('of %j is %s', (values, median) => {
    expect(lowerMedian(values)).toBe(median)
  })
})

describe('the day’s entries (v7)', () => {
  it('count a day with no trade as nothing measured — never a zero median', () => {
    const facts = dayFacts(input([]))
    expect(DayFactsSchema.parse(facts)).toEqual(facts)
    expect(facts.entry).toEqual({ n: 0, plan_age_median_min: null, plan_age_n: 0, fast_or_no_plan_n: 0, after_loss_15_n: 0, first_entry_mood: null })
  })

  it('take the median over the trades that had a plan, and count the fast, the planless and those after a loss', () => {
    const [p1, p2] = [plan('2026-10-20T09:00:00'), plan('2026-10-20T15:15:00')]
    const first = trade('2026-10-20T10:00:00', { from_plan_card_id: p1.id }) // plan 60 min before
    const second = trade('2026-10-20T15:21:00', { from_plan_card_id: p2.id }) // plan 6 min before, 5 after the loss
    const third = trade('2026-10-20T15:50:00') // no plan, 34 after the loss
    const facts = dayFacts(input([first, second, third], { plans: [p1, p2], settling: [loss(first, '2026-10-20T15:16:00')] }))
    expect(facts.entry).toMatchObject({ n: 3, plan_age_median_min: 6, plan_age_n: 2, fast_or_no_plan_n: 2, after_loss_15_n: 1 })
  })

  it('count a fill exactly 15 minutes after a loss, and a plan exactly 10 minutes old as not fast', () => {
    const p = plan('2026-10-20T15:21:00')
    const first = trade('2026-10-20T10:00:00')
    const second = trade('2026-10-20T15:31:00', { from_plan_card_id: p.id })
    const facts = dayFacts(input([first, second], { plans: [p], settling: [loss(first, '2026-10-20T15:16:00')] }))
    expect(facts.entry).toMatchObject({ fast_or_no_plan_n: 1, after_loss_15_n: 1 })
  })

  it('read his mood at the day’s first fill — not at a later one, and not one set after it', () => {
    const later = trade('2026-10-20T15:21:00')
    const first = trade('2026-10-20T10:00:00')
    const moods = [
      { account_id: ACCOUNT, broker_day: DAY, at: instantOf('2026-10-20T09:30:00'), mood: 'GREEDY' as const },
      { account_id: ACCOUNT, broker_day: DAY, at: instantOf('2026-10-20T10:05:00'), mood: 'ANGRY' as const },
    ]
    expect(dayFacts(input([later, first], { moods })).entry.first_entry_mood).toBe('GREEDY')
  })
})

describe('an older snapshot, and v7', () => {
  const one = trade('2026-10-20T15:21:00')
  const frozen = dayFacts(input([one]))

  it('is no for a v6 snapshot of the same day, a mood set since too — and refuses a v6 snapshot that carries entry facts', () => {
    const v6 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...withoutV9(frozen), facts_version: 6, entry: undefined, ceiling: undefined })))
    expect(v6.facts_version).toBe(6)
    const moods = [{ account_id: ACCOUNT, broker_day: DAY, at: instantOf('2026-10-20T09:00:00'), mood: 'TIRED' as const }]
    expect(factsDiffer(v6, dayFacts(input([one], { moods })))).toBe(false)
    expect(StoredDayFactsSchema.safeParse({ ...frozen, facts_version: 6 }).success).toBe(false)
  })

  it('is yes for a snapshot once the mood at entry differs from the one frozen', () => {
    const moods = [{ account_id: ACCOUNT, broker_day: DAY, at: instantOf('2026-10-20T09:00:00'), mood: 'TIRED' as const }]
    expect(factsDiffer(frozen, dayFacts(input([one])))).toBe(false)
    expect(factsDiffer(frozen, dayFacts(input([one], { moods })))).toBe(true)
  })
})
