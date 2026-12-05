import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { dayResultsPlace, openPositionsOf, type PlaceInput } from './place.ts'

/**
 * **Where «کارنامهٔ روز» stands** (DAY-STATS-1 §2.1, §4.1; D-1158) — every row of the plan's table: a past day the box;
 * today the feed until it is ended AND flat; "cannot tell" never flat; the broker's still-live day after his midnight; the
 * rules unread; a day ahead; the simulator's played day.
 */
const D = '2026-11-24'
const NEXT = '2026-11-25'
const ENDED = { ended_by: 'MANUAL', at: '2026-11-24T20:00:00Z', note: null } as const
const at = (over: Partial<PlaceInput>): PlaceInput => ({
  day: D, localToday: D, rules: { day: D, day_end: null }, openPositions: 0, playedClock: false, ...over,
})

describe('the place of the day\'s results', () => {
  it('is the box on a day before both his day and the broker\'s', () => {
    expect(dayResultsPlace(at({ day: '2026-11-23' }))).toBe('past')
    expect(dayResultsPlace(at({ day: '2026-10-01', openPositions: null, rules: null }))).toBe('past')
  })

  it('keeps the feed on his today while it is not ended — flat or not', () => {
    expect(dayResultsPlace(at({ openPositions: 0 }))).toBe('feed')
    expect(dayResultsPlace(at({ openPositions: 2 }))).toBe('feed')
  })

  it('is the box on today once it is ended and MetaTrader holds no open position', () => {
    expect(dayResultsPlace(at({ rules: { day: D, day_end: ENDED }, openPositions: 0 }))).toBe('ended')
  })

  it('keeps the feed on an ended day with a position still open — ended is not flat', () => {
    expect(dayResultsPlace(at({ rules: { day: D, day_end: ENDED }, openPositions: 1 }))).toBe('feed')
  })

  it('keeps the feed while the open positions cannot be told — never taken for flat', () => {
    expect(dayResultsPlace(at({ rules: { day: D, day_end: ENDED }, openPositions: null }))).toBe('feed')
  })

  it('treats the broker\'s day as live after his midnight: neither feed nor box, then the box once ended and flat', () => {
    // His tab says D+1; the broker's day is still D, trading.
    expect(dayResultsPlace(at({ day: D, localToday: NEXT, rules: { day: D, day_end: null }, openPositions: 0 }))).toBe('none')
    expect(dayResultsPlace(at({ day: D, localToday: NEXT, rules: { day: D, day_end: null }, openPositions: null }))).toBe('none')
    expect(dayResultsPlace(at({ day: D, localToday: NEXT, rules: { day: D, day_end: ENDED }, openPositions: 1 }))).toBe('none')
    expect(dayResultsPlace(at({ day: D, localToday: NEXT, rules: { day: D, day_end: ENDED }, openPositions: 0 }))).toBe('ended')
    // And his own today on that same night is the feed.
    expect(dayResultsPlace(at({ day: NEXT, localToday: NEXT, rules: { day: D, day_end: null } }))).toBe('feed')
  })

  it('with the rules unread knows only his own day live: a past day the box, today the feed — never today\'s box', () => {
    expect(dayResultsPlace(at({ rules: null, openPositions: 0 }))).toBe('feed')
    expect(dayResultsPlace(at({ day: '2026-11-23', rules: null }))).toBe('past')
  })

  it('draws nothing of either on a day ahead of both', () => {
    expect(dayResultsPlace(at({ day: NEXT }))).toBe('none')
    expect(dayResultsPlace(at({ day: NEXT, rules: null }))).toBe('none')
  })

  it('on the simulator\'s page a live day shows the feed on his today and nothing else — ended and flat or not', () => {
    expect(dayResultsPlace(at({ playedClock: true }))).toBe('feed')
    expect(dayResultsPlace(at({ playedClock: true, rules: { day: D, day_end: ENDED }, openPositions: 0 }))).toBe('feed')
    expect(dayResultsPlace(at({ playedClock: true, day: D, localToday: NEXT, rules: { day: D, day_end: ENDED }, openPositions: 0 }))).toBe('none')
    // A day played and long gone is an ordinary past day.
    expect(dayResultsPlace(at({ playedClock: true, day: '2026-11-01' }))).toBe('past')
  })
})

describe('the open positions the place reads', () => {
  const watching = (over: Partial<Extract<GuardStatus, { state: 'watching' }>>): GuardStatus => ({
    state: 'watching', account_id: 'mine', login: 1, at: '2026-11-24T12:00:00+03:30', broker_day: D, unavailable: [], unpriced: [], scale_differs: [],
    no_recorder: [], budget: null, sizing: null, trades: null, day_pnl_minor: null, balance_at_day_start_minor: null, prop: null, prop_drawdown: null,
    reader: 'never', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false }, ...over,
  })

  it('is the count while the guard watches this account', () => {
    expect(openPositionsOf(watching({ open_positions: 0 }), 'mine')).toBe(0)
    expect(openPositionsOf(watching({ open_positions: 3 }), 'mine')).toBe(3)
  })

  it('cannot be told — null, never 0 — with no status, another account, another state, or a status without the count', () => {
    expect(openPositionsOf(null, 'mine')).toBeNull()
    expect(openPositionsOf(watching({ open_positions: 0, account_id: 'other' }), 'mine')).toBeNull()
    expect(openPositionsOf({ state: 'starting' }, 'mine')).toBeNull()
    expect(openPositionsOf(watching({}), 'mine')).toBeNull()
  })
})
