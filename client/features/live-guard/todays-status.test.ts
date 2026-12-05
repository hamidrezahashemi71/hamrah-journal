import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { dayResultsPlace, openPositionsOf } from '../day-results/index.ts'
import type { AlertsAnswer } from './api.ts'
import { todaysStatus, type DayGuard } from './dayGuard.tsx'
import { askedOf, isOwnRead } from './useAlerts.ts'

/**
 * **Today's status comes from today's OWN read** (D-1161; BATCH 6's data-integrity NOTE 4, the owner's word of 2026-12-06).
 * `useResource` keeps the answer in hand while the next read is on its way, so on the way from a past day's tab to today the
 * read in hand is still the tab before's for one round trip. "Cannot tell" is never flat: until today's own read has
 * answered, «کارنامهٔ روز» on an ended today stays the feed — never the box on a flat that the older read reported.
 */
const MINE = 'acct-mine'
const TODAY = '2026-12-06'
const ENDED = { ended_by: 'MANUAL', at: '2026-12-06T20:00:00Z', note: null } as const

const watching = (open: number): GuardStatus => ({
  state: 'watching', account_id: MINE, login: 1, at: `${TODAY}T12:00:00+03:30`, broker_day: TODAY, unavailable: [], unpriced: [], scale_differs: [],
  no_recorder: [], budget: null, sizing: null, trades: null, day_pnl_minor: null, balance_at_day_start_minor: null, prop: null, prop_drawdown: null,
  reader: 'never', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false }, open_positions: open,
})
const answerOf = (guard: GuardStatus): AlertsAnswer => ({ alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard })
const guardOf = (status: GuardStatus, over: Partial<DayGuard>): DayGuard => ({
  alerts: { data: answerOf(status), error: null, loading: false, reload: () => undefined }, weights: { state: 'none' }, live: true, ownRead: true, ...over,
})
/** Where the day's results stand on an ended today, by the side column's own reading of the guard. */
const placeOn = (guard: DayGuard | null) => dayResultsPlace({
  day: TODAY, localToday: TODAY, rules: { day: TODAY, day_end: ENDED }, openPositions: openPositionsOf(todaysStatus(guard), MINE), playedClock: false,
})

describe('today\'s status, as the side column reads it', () => {
  it('is today\'s own read\'s — the box on an ended today once it reads flat', () => {
    const own = guardOf(watching(0), {})
    expect(todaysStatus(own)).toEqual(watching(0))
    expect(placeOn(own)).toBe('ended')
  })

  it('is nothing while the read in hand is the tab before\'s — the feed stays, never the box on that read\'s flat', () => {
    // From yesterday's tab to an ended today: yesterday's answer stands until today's first read answers.
    const before = guardOf(watching(0), { ownRead: false })
    expect(todaysStatus(before)).toBeNull()
    expect(placeOn(before)).toBe('feed')
  })

  it('is nothing on a past day\'s panel, whatever its read says — a record, never about now', () => {
    expect(todaysStatus(guardOf(watching(0), { live: false }))).toBeNull()
    expect(todaysStatus(null)).toBeNull()
  })
})

describe('whose read the answer in hand is', () => {
  const asked = (accountId: string, day: string) => ({ asked: askedOf(accountId, day) })

  it('is the panel\'s own only when it was asked for this account and this day', () => {
    expect(isOwnRead(asked(MINE, TODAY), MINE, TODAY)).toBe(true)
    // The tab before's — another day, or another account on the same day.
    expect(isOwnRead(asked(MINE, '2026-12-05'), MINE, TODAY)).toBe(false)
    expect(isOwnRead(asked('acct-other', TODAY), MINE, TODAY)).toBe(false)
  })

  it('is never own with no answer yet, or with no day asked', () => {
    expect(isOwnRead(null, MINE, TODAY)).toBe(false)
    expect(isOwnRead(asked(MINE, TODAY), MINE, null)).toBe(false)
  })
})
