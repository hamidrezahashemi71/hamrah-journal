import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { STALE_AFTER_MS } from './freshness.ts'
import { againFor, IDLE, pressSays, type Press } from './readAgain.ts'

/**
 * **«خواندن دوباره»: what the press says — pure** (GUARD-READ-1 G2, D-1148; B1, B5). "Read" is a count from a status
 * received after the press was answered, for the account pressed — never a time, never the status in hand when the answer
 * came. Past 20 s on the one timer's clock: «not read yet», still listening. Red-proofs, this file alone: the status in
 * hand at the answer read as an answer; another account's count taken; "read" by the read's time; the bound at 20 001
 * read as past it; a negative age said as past the bound; a refused press said as reading.
 */
const MINE = 'acct-mine'
const AT_PERF = 50_000
const watching = (over: Partial<Extract<GuardStatus, { state: 'watching' }>> = {}): GuardStatus => ({
  state: 'watching', account_id: MINE, login: 53_270_668, at: '2026-12-04T15:26:05+03:30', broker_day: '2026-12-04', unavailable: [], unpriced: [],
  scale_differs: [], no_recorder: [], budget: null, sizing: null, prop: null, trades: null, day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000,
  reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
  deals_asked: 3, deals_at: '2026-12-04T15:20:00+03:30', ...over,
})
const BEFORE = watching()
const asked = (count: number, before: GuardStatus | null = BEFORE): Press => ({ state: 'asked', accountId: MINE, atPerf: AT_PERF, asked: count, before })

describe('what «خواندن دوباره» says', () => {
  it('nothing before a press, and nothing for a press on another account', () => {
    expect(pressSays(IDLE, BEFORE, MINE, AT_PERF)).toEqual({ says: 'none' })
    expect(pressSays(asked(4), BEFORE, 'acct-other', AT_PERF)).toEqual({ says: 'none' })
  })

  it('«reading» while it is sent, and once answered until a later status says its count', () => {
    expect(pressSays({ state: 'sending', accountId: MINE, atPerf: AT_PERF }, BEFORE, MINE, AT_PERF + 300)).toEqual({ says: 'reading' })
    expect(pressSays(asked(4), BEFORE, MINE, AT_PERF + 5_000)).toEqual({ says: 'reading' })
    expect(pressSays(asked(4), watching({ deals_asked: 3, at: '2026-12-04T15:26:10+03:30' }), MINE, AT_PERF + 5_000)).toEqual({ says: 'reading' })
  })

  it('«read», at the read\'s own moment, once a status received after the answer says a count at least its own', () => {
    const read = watching({ deals_asked: 4, deals_at: '2026-12-04T15:26:12+03:30', at: '2026-12-04T15:26:15+03:30' })
    expect(pressSays(asked(4), read, MINE, AT_PERF + 9_000)).toEqual({ says: 'read', at: '2026-12-04T15:26:12+03:30' })
    expect(pressSays(asked(4), watching({ deals_asked: 6, deals_at: '2026-12-04T15:26:22+03:30' }), MINE, AT_PERF + 30_000)).toEqual({ says: 'read', at: '2026-12-04T15:26:22+03:30' })
  })

  it('never «read» from the status in hand when the answer came — a journal restarted since counts from 0 again (B1)', () => {
    const oldRun = watching({ deals_asked: 9, deals_at: '2026-12-04T15:10:00+03:30' })
    expect(pressSays(asked(1, oldRun), oldRun, MINE, AT_PERF + 2_000)).toEqual({ says: 'reading' })
  })

  it('never «read» by a time: a read moment after the press with a count below it is still reading', () => {
    expect(pressSays(asked(4), watching({ deals_asked: 3, deals_at: '2026-12-04T15:30:00+03:30' }), MINE, AT_PERF + 1_000)).toEqual({ says: 'reading' })
  })

  it('never another account\'s count: the guard watching another account, or MetaTrader not answering', () => {
    expect(pressSays(asked(4), watching({ account_id: 'acct-other', deals_asked: 7 }), MINE, AT_PERF + 1_000)).toEqual({ says: 'reading' })
    expect(pressSays(asked(4), { state: 'absent', reason: 'terminal' }, MINE, AT_PERF + 1_000)).toEqual({ says: 'reading' })
    expect(pressSays(asked(4), watching({ deals_asked: null, deals_at: null }), MINE, AT_PERF + 1_000)).toEqual({ says: 'reading' })
  })

  it('«not read yet» past 20 s on the timer\'s clock — still listening: a read that comes later is still said', () => {
    expect(pressSays(asked(4), BEFORE, MINE, AT_PERF + STALE_AFTER_MS)).toEqual({ says: 'reading' })
    expect(pressSays(asked(4), BEFORE, MINE, AT_PERF + STALE_AFTER_MS + 1)).toEqual({ says: 'notRead' })
    expect(pressSays({ state: 'sending', accountId: MINE, atPerf: AT_PERF }, BEFORE, MINE, AT_PERF + 25_000)).toEqual({ says: 'notRead' })
    expect(pressSays(asked(4), watching({ deals_asked: 4, deals_at: '2026-12-04T15:27:00+03:30' }), MINE, AT_PERF + 60_000)).toEqual({ says: 'read', at: '2026-12-04T15:27:00+03:30' })
  })

  it('no age is no age: a clock read before the press, or NaN, says no more than «reading»', () => {
    expect(pressSays(asked(4), BEFORE, MINE, AT_PERF - 900)).toEqual({ says: 'reading' })
    expect(pressSays(asked(4), BEFORE, MINE, Number.NaN)).toEqual({ says: 'reading' })
  })

  it('«not read yet» at once for a press refused or not sent — never a guessed cause (B5)', () => {
    expect(pressSays({ state: 'refused', accountId: MINE, atPerf: AT_PERF }, BEFORE, MINE, AT_PERF + 100)).toEqual({ says: 'notRead' })
  })

  it('is drawn only with a read of his to read again — never while MetaTrader is silent, the guard quiet or off', () => {
    const press = (): void => undefined
    expect(againFor({ shows: 'read', at: '2026-12-04T15:26:05+03:30', fresh: false, ageMs: null }, { says: 'none' }, press)).toEqual({ says: { says: 'none' }, press })
    for (const read of [{ shows: 'silent', lastAnswerAt: null }, { shows: 'quiet' }, { shows: 'none' }] as const) expect(againFor(read, { says: 'notRead' }, press)).toBeNull()
  })
})
