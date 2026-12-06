import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { guardChangeOf, hasChangedSince } from './recorded.ts'

/**
 * **When the day view re-reads because the server changed something by itself** (5L-B; UX-7 item 4, D-845). The screen
 * itself — a card appearing, the clock line going, with no reload — is `e2e/live-guard.spec.ts`'s and
 * `e2e/day-context.spec.ts`'s.
 *
 * Red-proofs, each run against this file alone: a re-read on the first answer; a re-read on every answer while
 * nothing moved; another account's writes taken for this one's; the clock state left out of the key (the case of
 * 2026-10-30: the clock measured, the context's «سنجیده نشده» stood until a reload) — each turned a case below red.
 */
const watching = (account_id: string, recorded_at: string | null, moves_at: string | null = null, calendar: 'none' | 'stale' | 'fresh' = 'fresh'): Extract<GuardStatus, { state: 'watching' }> => ({
  state: 'watching', account_id, login: 53_196_379, at: '2026-10-12T12:30:00+03:30', broker_day: '2026-10-12', unavailable: [], unpriced: [], scale_differs: [], no_recorder: [],
  budget: null, sizing: null, prop: null, trades: null, day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000, reader: 'never', recorded_at, moves_at, calendar, price_unjudged: [], weights: { news_active: [], drawdown_active: false },
})
const FIRST = '2026-10-12T12:31:00+03:30'
const LATER = '2026-10-12T12:45:05+03:30'

describe('what the guard changed by itself', () => {
  it('moves when it writes a card or stores a level move — either one', () => {
    const before = guardChangeOf(watching('mine', FIRST, null), 'mine')
    expect(hasChangedSince(before, guardChangeOf(watching('mine', FIRST, LATER), 'mine'))).toBe(true)
    expect(hasChangedSince(before, guardChangeOf(watching('mine', LATER, null), 'mine'))).toBe(true)
  })

  it('moves on a second write at the SAME instant — the simulator’s played clock standing still (D-1176)', () => {
    // The gate of 2026-12-06: the replay paused, its #result written at the played 02:50, then a manual Buy's #trade at
    // the same 02:50 — `recorded_at` stood, the day was never read again, and the #trade never appeared.
    const once = guardChangeOf({ ...watching('mine', FIRST), writes: 1 }, 'mine')
    expect(hasChangedSince(once, guardChangeOf({ ...watching('mine', FIRST), writes: 2 }, 'mine'))).toBe(true)
    expect(hasChangedSince(once, guardChangeOf({ ...watching('mine', FIRST), writes: 1 }, 'mine')), 'no write, no re-read').toBe(false)
  })

  it('moves when the broker’s clock is measured at last — «ساعت بروکر سنجیده نشده» goes without a reload', () => {
    expect(hasChangedSince(guardChangeOf({ state: 'clock' }, 'mine'), guardChangeOf(watching('mine', null), 'mine'))).toBe(true)
  })

  it('moves when SIG-A\'s shadow pass keeps a signal or the 09:30 proposal — and an older server\'s status, without it, is a key too', () => {
    const before = guardChangeOf(watching('mine', FIRST), 'mine')
    expect(hasChangedSince(before, guardChangeOf({ ...watching('mine', FIRST), signals_at: LATER }, 'mine'))).toBe(true)
    expect(hasChangedSince(guardChangeOf({ ...watching('mine', FIRST), signals_at: FIRST }, 'mine'), guardChangeOf({ ...watching('mine', FIRST), signals_at: LATER }, 'mine'))).toBe(true)
    expect(hasChangedSince(before, guardChangeOf({ ...watching('mine', FIRST), signals_at: null }, 'mine'))).toBe(false)
  })

  it('moves when SIG-A\'s condition engine keeps a plan\'s rule that fired — and an older server\'s status, without it, is a key too', () => {
    const before = guardChangeOf(watching('mine', FIRST), 'mine')
    expect(hasChangedSince(before, guardChangeOf({ ...watching('mine', FIRST), conditions_at: LATER }, 'mine'))).toBe(true)
    expect(hasChangedSince(guardChangeOf({ ...watching('mine', FIRST), conditions_at: FIRST }, 'mine'), guardChangeOf({ ...watching('mine', FIRST), conditions_at: LATER }, 'mine'))).toBe(true)
    expect(hasChangedSince(before, guardChangeOf({ ...watching('mine', FIRST), conditions_at: null }, 'mine'))).toBe(false)
    // BRK-1's pass filling a breakout snapshot (D-872) moves it the same way.
    expect(hasChangedSince(before, guardChangeOf({ ...watching('mine', FIRST), breakouts_at: LATER }, 'mine'))).toBe(true)
    expect(hasChangedSince(before, guardChangeOf({ ...watching('mine', FIRST), breakouts_at: null }, 'mine'))).toBe(false)
  })

  it('moves when the news calendar comes fresh or goes stale', () => {
    expect(hasChangedSince(guardChangeOf(watching('mine', null, null, 'stale'), 'mine'), guardChangeOf(watching('mine', null, null, 'fresh'), 'mine'))).toBe(true)
  })

  it('does not move while nothing did, and never for another account’s writes', () => {
    expect(hasChangedSince(guardChangeOf(watching('mine', FIRST), 'mine'), guardChangeOf(watching('mine', FIRST), 'mine'))).toBe(false)
    expect(hasChangedSince(guardChangeOf(watching('other', FIRST), 'mine'), guardChangeOf(watching('other', LATER), 'mine'))).toBe(false)
  })
})

describe('the first answer', () => {
  it('never asks for a re-read — the page has only just read everything', () => {
    expect(hasChangedSince(undefined, guardChangeOf(watching('mine', FIRST), 'mine'))).toBe(false)
    expect(hasChangedSince(undefined, guardChangeOf({ state: 'off' }, 'mine'))).toBe(false)
  })
})
