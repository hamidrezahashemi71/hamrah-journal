import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { hasRecordedSince, recordedAtOf } from './recorded.ts'

/**
 * **When the day view re-reads because the guard wrote a card** (5L-B). The screen itself — a card appearing with no
 * reload — is `e2e/live-guard.spec.ts`'s.
 *
 * Red-proofs, each run against this file alone (three): a re-read on the first answer; a re-read on every answer while
 * the instant stands still; another account's writes taken for this one's — each turned a case below red.
 */
const watching = (account_id: string, recorded_at: string | null): GuardStatus => ({
  state: 'watching', account_id, login: 53_196_379, at: '2026-10-12T12:30:00+03:30', broker_day: '2026-10-12', unavailable: [], unpriced: [], scale_differs: [], no_recorder: [],
  budget: null, sizing: null, day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000, reader: 'never', recorded_at, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
})
const FIRST = '2026-10-12T12:31:00+03:30'
const LATER = '2026-10-12T12:45:05+03:30'

describe('when the guard last wrote a card', () => {
  it('is its status’s own instant, for the account it is watching', () => {
    expect(recordedAtOf(watching('mine', FIRST), 'mine')).toBe(FIRST)
    expect(recordedAtOf(watching('mine', null), 'mine')).toBeNull()
  })

  it('is nothing for another account, and nothing while the guard is not watching', () => {
    expect(recordedAtOf(watching('other', FIRST), 'mine')).toBeNull()
    expect(recordedAtOf({ state: 'off' }, 'mine')).toBeNull()
    expect(recordedAtOf({ state: 'absent', reason: 'terminal' }, 'mine')).toBeNull()
  })
})

describe('whether the page re-reads', () => {
  it('never on the first answer: the page has only just read everything', () => {
    expect(hasRecordedSince(undefined, FIRST)).toBe(false)
    expect(hasRecordedSince(undefined, null)).toBe(false)
  })

  it('when the instant appears, and when it moves', () => {
    expect(hasRecordedSince(null, FIRST)).toBe(true)
    expect(hasRecordedSince(FIRST, LATER)).toBe(true)
  })

  it('not while it stands still, and not when it goes away — a restarted guard has written nothing new', () => {
    expect(hasRecordedSince(FIRST, FIRST)).toBe(false)
    expect(hasRecordedSince(null, null)).toBe(false)
    expect(hasRecordedSince(FIRST, null)).toBe(false)
  })
})
