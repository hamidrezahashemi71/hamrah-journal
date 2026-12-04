import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { TICK_MS } from '../../../server/live/loop.ts'
import { ageParts, freshnessOf, nextStepMs, STALE_AFTER_MS, withinBound, type FreshnessInput } from './freshness.ts'
import { answered, drifted, DRIFT_MS, forgotten, NO_MEMORY, sinceAdvance, type ReadMemory } from './memory.ts'

/**
 * **Is what he sees of MetaTrader current?** (GUARD-BOX-1 C5, the week note's item 8; D-1143) — the pure rule and the
 * page's memory of it. The bound is 20 s, ruled; fresh only for a finite age in [0, 20 000] ms on BOTH measures where the
 * page has two; a page that woke has seen no read until the next answer; a page read that fails is simply older.
 * Red-proofs, each against this file alone: the bound at 20 001; NaN let through; the wall check on a played clock; the
 * wall check dropped on the journal; a forgotten memory kept; a silent state drawn as a read; the timer stepping only
 * once a second past the bound (the review's MINOR 1).
 */
const MINE = 'acct-mine'
const AT = '2026-12-04T15:26:05+03:30'
const watching = (over: { account_id?: string; at?: string } = {}): GuardStatus => ({
  state: 'watching', account_id: MINE, login: 53_270_668, at: AT, broker_day: '2026-12-04', trades: null,
  unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], sizing: null, prop: null, day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000,
  budget: null, reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
  ...over,
})
const input = (over: Partial<FreshnessInput> = {}): FreshnessInput => ({
  status: watching(), accountId: MINE, sinceAdvanceMs: 0, wallAgeMs: 0, playedClock: false, lastAnswerAt: null, ...over,
})
/** Fresh: a read of his, and said fresh. */
const isFresh = (over: Partial<FreshnessInput>): boolean => {
  const state = freshnessOf(input(over))
  return state.shows === 'read' && state.fresh
}

describe('the bound', () => {
  it('is 20 s — the guard\'s tick of 5 s, four times', () => {
    expect(STALE_AFTER_MS).toBe(20_000)
    expect(STALE_AFTER_MS).toBe(TICK_MS * 4)
  })

  it('says 20 000 ms fresh and 20 001 stale, on the page\'s measure and on the read\'s own', () => {
    expect(isFresh({ sinceAdvanceMs: 20_000, wallAgeMs: 20_000 })).toBe(true)
    expect(isFresh({ sinceAdvanceMs: 20_001, wallAgeMs: 0 })).toBe(false)
    expect(isFresh({ sinceAdvanceMs: 0, wallAgeMs: 20_001 })).toBe(false)
    expect(withinBound(0)).toBe(true)
    expect(withinBound(20_000)).toBe(true)
    expect(withinBound(20_001)).toBe(false)
  })

  it('never says NaN, an infinite or a negative age fresh — the time never looks fresh over stale data', () => {
    for (const age of [Number.NaN, Number.POSITIVE_INFINITY, -1, -20_000]) {
      expect(withinBound(age)).toBe(false)
      expect(isFresh({ sinceAdvanceMs: age })).toBe(false)
      expect(isFresh({ wallAgeMs: age })).toBe(false)
    }
    // A time that does not parse is NaN on the wall: not fresh.
    expect(isFresh({ status: watching({ at: 'not a time' }), wallAgeMs: Date.now() - Date.parse('not a time') })).toBe(false)
  })
})

describe('the two clocks', () => {
  it('on the journal, the read\'s own instant must be within the bound too: a page that just saw an hours-old read is not fresh', () => {
    expect(isFresh({ sinceAdvanceMs: 300, wallAgeMs: 3 * 3_600_000 })).toBe(false)
    const state = freshnessOf(input({ sinceAdvanceMs: 300, wallAgeMs: 3 * 3_600_000 }))
    expect(state).toEqual({ shows: 'read', at: AT, fresh: false, ageMs: 3 * 3_600_000 })
  })

  it('on a played clock (the simulator, ×30) the wall clock is not a measure: the page\'s own decides alone', () => {
    // Five real seconds at ×30 are 150 played seconds: a read the page saw 5 s ago is fresh there.
    expect(isFresh({ playedClock: true, sinceAdvanceMs: 5_000, wallAgeMs: 150_000 })).toBe(true)
    expect(isFresh({ playedClock: true, sinceAdvanceMs: 5_000, wallAgeMs: Number.NaN })).toBe(true)
    expect(isFresh({ playedClock: true, sinceAdvanceMs: 20_001, wallAgeMs: 0 })).toBe(false)
    expect(freshnessOf(input({ playedClock: true, sinceAdvanceMs: 4_000, wallAgeMs: Number.NaN }))).toEqual({ shows: 'read', at: AT, fresh: true, ageMs: 4_000 })
  })

  it('says the read\'s own age on the journal, and none while the page has not seen it since it woke', () => {
    expect(freshnessOf(input({ sinceAdvanceMs: 1_000, wallAgeMs: 6_000 }))).toEqual({ shows: 'read', at: AT, fresh: true, ageMs: 6_000 })
    expect(freshnessOf(input({ sinceAdvanceMs: Number.NaN, wallAgeMs: 2_000 }))).toEqual({ shows: 'read', at: AT, fresh: false, ageMs: null })
    expect(freshnessOf(input({ sinceAdvanceMs: 100, wallAgeMs: -4_000 }))).toEqual({ shows: 'read', at: AT, fresh: false, ageMs: null })
  })
})

describe('what it says while not reading his account', () => {
  it('silent — the connector, the terminal or its route not answering, or an answer it cannot read — with the last answer seen', () => {
    for (const status of [
      { state: 'absent', reason: 'connector' }, { state: 'absent', reason: 'terminal' }, { state: 'absent', reason: 'route' }, { state: 'unreadable' },
    ] satisfies GuardStatus[]) {
      expect(freshnessOf(input({ status, lastAnswerAt: AT }))).toEqual({ shows: 'silent', lastAnswerAt: AT })
      expect(freshnessOf(input({ status, lastAnswerAt: null }))).toEqual({ shows: 'silent', lastAnswerAt: null })
    }
  })

  it('quiet — starting, the broker\'s clock not measured, not bound, another account: the guard\'s own words say it', () => {
    for (const status of [{ state: 'starting' }, { state: 'clock' }, { state: 'unbound', login: 96_938 }, watching({ account_id: 'acct-other' })] satisfies GuardStatus[]) {
      expect(freshnessOf(input({ status }))).toEqual({ shows: 'quiet' })
    }
  })

  it('nothing — the guard off in this process, or no status (a past day, nothing read yet)', () => {
    expect(freshnessOf(input({ status: { state: 'off' } }))).toEqual({ shows: 'none' })
    expect(freshnessOf(input({ status: null }))).toEqual({ shows: 'none' })
  })
})

describe('the page\'s memory', () => {
  const seen = (memory: ReadMemory, token: unknown, perf: number, at = AT): ReadMemory => answered(memory, MINE, token, at, perf)

  it('advances on a new read, and not on the same one answered again', () => {
    const first = seen(NO_MEMORY, AT, 1_000)
    expect(first).toEqual({ accountId: MINE, token: AT, seenAtPerf: 1_000, lastAnswerAt: AT })
    expect(seen(first, AT, 6_000)).toBe(first)
    const next = '2026-12-04T15:26:10+03:30'
    expect(seen(first, next, 6_000, next)).toEqual({ accountId: MINE, token: next, seenAtPerf: 6_000, lastAnswerAt: next })
  })

  it('a page read that fails is no answer: the same status in hand, so its age keeps growing until it is stale', () => {
    const memory = seen(NO_MEMORY, AT, 1_000)
    // The poll failed four times: the page still holds the status it had, and answers it again.
    const after = [6_000, 11_000, 16_000, 21_001].reduce((held, perf) => seen(held, AT, perf), memory)
    expect(after).toBe(memory)
    expect(sinceAdvance(after, 21_001)).toBe(20_001)
    expect(isFresh({ sinceAdvanceMs: sinceAdvance(after, 21_001), wallAgeMs: 20_001 })).toBe(false)
  })

  it('forgets on waking: no age is fresh until the next answer, which re-arms it — and on the journal the read\'s own instant then judges it', () => {
    const memory = seen(NO_MEMORY, AT, 1_000)
    const woke = forgotten(memory)
    expect(woke.seenAtPerf).toBeNaN()
    expect(woke.lastAnswerAt).toBe(AT)
    // The laptop slept: the monotonic clock may say a second, the memory says nothing.
    expect(isFresh({ sinceAdvanceMs: sinceAdvance(woke, 2_000), wallAgeMs: 1_000 })).toBe(false)
    expect(forgotten(woke)).toBe(woke)
    // The next answer, even of the same old read, re-arms the page's measure — the wall then says it is hours old.
    const again = seen(woke, AT, 50_000)
    expect(again.seenAtPerf).toBe(50_000)
    expect(isFresh({ sinceAdvanceMs: sinceAdvance(again, 50_000), wallAgeMs: 3 * 3_600_000 })).toBe(false)
    expect(isFresh({ sinceAdvanceMs: sinceAdvance(again, 50_000), wallAgeMs: 4_000 })).toBe(true)
  })

  it('forgets when the wall clock moves more than 2 s apart from the monotonic one', () => {
    expect(DRIFT_MS).toBe(2_000)
    expect(drifted(1_000, 3_000)).toBe(false)
    expect(drifted(1_000, 3_001)).toBe(true)
    expect(drifted(1_000, -1_001)).toBe(true)
  })

  it('another account\'s answer starts over: nothing of the first is said for it', () => {
    const mine = seen(NO_MEMORY, AT, 1_000)
    expect(answered(mine, 'acct-other', AT, AT, 2_000)).toEqual({ accountId: 'acct-other', token: AT, seenAtPerf: 2_000, lastAnswerAt: AT })
  })
})

describe('the one timer\'s next step (the review\'s MINOR 1)', () => {
  it('steps once a second while no age is near the bound', () => {
    expect(nextStepMs([0, 3_400], 1_000)).toBe(1_000)
    expect(nextStepMs([], 1_000)).toBe(1_000)
  })

  it('steps at the first millisecond past 20 000 of the nearest age — so the fresh ink never outlives the bound', () => {
    expect(nextStepMs([19_500], 1_000)).toBe(501)
    expect(nextStepMs([4_000, 19_999.5], 1_000)).toBe(2)
    expect(nextStepMs([20_000], 1_000)).toBe(1)
    // Stepped then: the age is past the bound, and said stale.
    expect(withinBound(19_500 + nextStepMs([19_500], 1_000))).toBe(false)
    expect(withinBound(19_999.5 + nextStepMs([19_999.5], 1_000))).toBe(false)
  })

  it('asks nothing early for an age not within the bound: past it, negative, NaN — and never less than 1 ms', () => {
    expect(nextStepMs([20_001, -5, Number.NaN, Number.POSITIVE_INFINITY], 1_000)).toBe(1_000)
    expect(nextStepMs([20_000.9], 1_000)).toBe(1_000)
    expect(nextStepMs([19_999.99], 1_000)).toBe(2)
    expect(nextStepMs([0], 0.25)).toBe(1)
  })
})

describe('ageParts', () => {
  it('says whole seconds under a minute, whole minutes after', () => {
    expect(ageParts(0)).toEqual({ unit: 's', value: 0 })
    expect(ageParts(20_999)).toEqual({ unit: 's', value: 20 })
    expect(ageParts(59_999)).toEqual({ unit: 's', value: 59 })
    expect(ageParts(60_000)).toEqual({ unit: 'min', value: 1 })
    expect(ageParts(3 * 3_600_000)).toEqual({ unit: 'min', value: 180 })
  })
})
