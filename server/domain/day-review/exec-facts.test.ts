import { describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { DayFactsSchema, StoredDayFactsSchema } from '../../../shared/schemas/day-review.ts'
import type { PlanSweep } from '../../../shared/schemas/plan-sweep.ts'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'
import { makeCardOfKind, makeTradeCard, testId } from '../../test-support/fixtures.ts'
import { execFactLines } from '../day-export/stamp-text.ts'
import { dayFacts, factsDiffer } from './facts.ts'
import { isTrade, type DayReviewInput } from './input.ts'

/**
 * v10 (EXEC-1, PLAN-SWEEP; D-710): «ورود از پلن: n از m · دستی: k», and what the next morning's sweep decided of the
 * day's plans. The broker runs at UTC+3.
 */
const ACCOUNT = testId('account')
const DAY = '2026-10-22'
const instantOf = (broker: string): string => new Date(Date.parse(`${broker}Z`) - 180 * 60_000).toISOString()
const trade = (broker: string, position: string | null): Card =>
  makeTradeCard(ACCOUNT, { day: DAY, mt5_broker_time: broker, occurred_at: instantOf(broker), mt5_position_ticket: position })
const plan = (): Card => makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, occurred_at: instantOf('2026-10-22T09:00:00') })

const input = (cards: Card[], positions: ReadonlySet<string> | null, sweeps: PlanSweep[] = []): DayReviewInput => ({
  day: DAY, cards, settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
  setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null },
  contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {},
  stamps: { ...NO_STAMP_INPUT, trades: cards.filter(isTrade), executorPositions: positions },
  dayEnd: null,
  sweeps,
})

const swept = (card: Card, choice: PlanSweep['choice']): PlanSweep =>
  ({ card_id: card.id, account_id: ACCOUNT, broker_day: '2026-10-23', choice, actor: 'system', at: '2026-10-22T21:00:05.000Z' })

describe('where the day’s entries came from', () => {
  it('two from a plan, one by hand, one with no position — out of the same n as entry', () => {
    const cards = [trade('2026-10-22T10:00:00', 'POSITION:1'), trade('2026-10-22T11:00:00', 'POSITION:2'), trade('2026-10-22T12:00:00', 'POSITION:3'), trade('2026-10-22T13:00:00', null)]
    const facts = dayFacts(input(cards, new Set(['POSITION:1', 'POSITION:2'])))
    expect(DayFactsSchema.parse(facts)).toEqual(facts)
    expect(facts.entries).toEqual({ plan_n: 2, manual_n: 1, unknown_n: 1 })
    expect(facts.entries.plan_n + facts.entries.manual_n + facts.entries.unknown_n).toBe(facts.entry.n)
  })

  it('with the ledger not read, every one is unknown — never MANUAL', () => {
    expect(dayFacts(input([trade('2026-10-22T10:00:00', 'POSITION:1')], null)).entries).toEqual({ plan_n: 0, manual_n: 0, unknown_n: 1 })
  })
})

describe('what the next morning’s sweep decided', () => {
  it('counts the day’s own plans withdrawn and marked missed — never another day’s', () => {
    const [a, b] = [plan(), plan()]
    const elsewhere = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: '2026-10-21' })
    expect(dayFacts(input([a, b], null, [swept(a, 'WITHDRAWN'), swept(b, 'MISSED'), swept(elsewhere, 'MISSED')])).sweep).toEqual({ withdrawn_n: 1, missed_n: 1 })
    expect(dayFacts(input([a], null)).sweep).toEqual({ withdrawn_n: 0, missed_n: 0 })
  })
})

describe('a v9 snapshot', () => {
  it('is not changed by v10’s figures — and v9 refuses facts carrying them', () => {
    const one = trade('2026-10-22T10:00:00', 'POSITION:1')
    const v10 = dayFacts(input([one], new Set(['POSITION:1'])))
    const v9 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...v10, facts_version: 9, entries: undefined, sweep: undefined, survive: undefined, waiting: undefined, tips: undefined })))
    expect(v9.facts_version).toBe(9)
    expect(factsDiffer(v9, dayFacts(input([one], null)))).toBe(false)
    expect(StoredDayFactsSchema.safeParse({ ...v10, facts_version: 9 }).success).toBe(false)
    expect(factsDiffer(v10, dayFacts(input([one], null)))).toBe(true)
  })
})

describe('day.md’s v10 lines', () => {
  it('say the entries’ sources out of n, and the sweep only when it decided something', () => {
    const [a, b] = [plan(), plan()]
    const cards = [trade('2026-10-22T10:00:00', 'POSITION:1'), trade('2026-10-22T11:00:00', 'POSITION:2'), a, b]
    expect(execFactLines(dayFacts(input(cards, new Set(['POSITION:1']), [swept(a, 'WITHDRAWN'), swept(b, 'MISSED')])))).toEqual([
      '- Entries from a plan: 1 of 2 · manual: 1.',
      '- Plans left open, decided the next morning: 1 withdrawn · 1 marked missed.',
    ])
    expect(execFactLines(dayFacts(input([a], null)))).toEqual([])
  })

  it('an older snapshot says nothing of either', () => {
    const v10 = dayFacts(input([trade('2026-10-22T10:00:00', 'POSITION:1')], new Set(['POSITION:1'])))
    const v9 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...v10, facts_version: 9, entries: undefined, sweep: undefined, survive: undefined, waiting: undefined, tips: undefined })))
    expect(execFactLines(v9)).toEqual([])
  })
})
