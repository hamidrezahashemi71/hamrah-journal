import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { STALE_AFTER_MS, freshnessOf, type ReadState } from '../mt-read/freshness.ts'
import { MtReadContext } from '../mt-read/MtReadScope.tsx'
import { todaysStatus, type DayGuard } from '../live-guard/dayGuard.tsx'
import { liveSignOf, type LiveSignInput } from './liveSign.ts'
import { LiveTradeSign } from './LiveTradeSign.tsx'

/**
 * **A live trade wears its sign** (UX-13 item 3, his Q1 = A; D-1165): `live` only while the journal holds the trade open
 * AND today's own read is fresh, of its account, and names its position; every doubt is `unknown` — never `live`; a trade
 * the journal does not hold open wears nothing. The freshness is the page's ONE (`freshnessOf` on its one timer, its `now`
 * injected there) — so the bound is proved here through it: 20 000 ms is fresh, 20 001 is not.
 */
const MINE = 'acct-mine'
const AT = '2026-12-06T12:00:00+03:30'
const TICKET = 'POSITION:386000001'
/** The read's time as an attribute carries it: isolated left to right (`attributeText`, D-1157) — in English as in Farsi. */
const ISOLATED = '\u206612:00:00\u2069'

/** `tickets` null: a status from a server older than D-1164, which names none. */
const watching = (over: Partial<Extract<GuardStatus, { state: 'watching' }>> = {}, tickets: readonly string[] | null = [TICKET]): GuardStatus => ({
  state: 'watching', account_id: MINE, login: 1, at: AT, broker_day: '2026-12-06', unavailable: [], unpriced: [], scale_differs: [],
  no_recorder: [], budget: null, sizing: null, trades: null, day_pnl_minor: null, balance_at_day_start_minor: null, prop: null, prop_drawdown: null,
  reader: 'never', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [], weights: { news_active: [], drawdown_active: false },
  open_positions: 1, ...(tickets === null ? {} : { open_tickets: tickets }), ...over,
})
/** The page's ONE freshness of a status, its ages measured at an injected now. */
const readOf = (status: GuardStatus, ageMs = 1_000, accountId = MINE): ReadState => freshnessOf({
  status, accountId, sinceAdvanceMs: ageMs, wallAgeMs: ageMs, playedClock: false, lastAnswerAt: AT,
})
const TRADE = { account_id: MINE, volume_lots_hundredths: 10, mt5_ticket: 'DEAL:1', mt5_position_ticket: TICKET }
const signOf = (over: Partial<LiveSignInput> = {}): string => {
  const status = over.status === undefined ? watching() : over.status
  return liveSignOf({ trade: TRADE, settling: [], status, read: status === null ? null : readOf(status), ...over })
}

describe('a #trade\'s sign', () => {
  it('is live while the journal holds it open and today\'s fresh read of its account names its position', () => {
    expect(signOf()).toBe('live')
  })

  it('cannot be told when the read names no tickets (an older server), or a fresh read lacks its ticket (closed, not synced)', () => {
    expect(signOf({ status: watching({}, null) })).toBe('unknown')
    expect(signOf({ status: watching({ open_tickets: [] }) })).toBe('unknown')
    expect(signOf({ status: watching({ open_tickets: ['POSITION:386000002'] }) })).toBe('unknown')
  })

  it('cannot be told when the read is of another account, or the guard is not watching', () => {
    expect(signOf({ status: watching({ account_id: 'acct-other' }) })).toBe('unknown')
    // The page's own read fresh — but of another account than the trade's: its tickets are never this trade's.
    const theirs = watching({ account_id: 'acct-other' })
    expect(signOf({ status: theirs, read: readOf(theirs, 1_000, 'acct-other') })).toBe('unknown')
    expect(signOf({ status: { state: 'absent', reason: 'connector' } })).toBe('unknown')
    expect(signOf({ status: { state: 'unbound', login: 1 } })).toBe('unknown')
  })

  it('cannot be told on a read past the bound — 20 000 ms is fresh, 20 001 is not — or the freshness of another read', () => {
    expect(signOf({ read: readOf(watching(), STALE_AFTER_MS) })).toBe('live')
    expect(signOf({ read: readOf(watching(), STALE_AFTER_MS + 1) })).toBe('unknown')
    expect(signOf({ read: readOf(watching({ at: '2026-12-06T11:59:55+03:30' })) })).toBe('unknown')
    expect(signOf({ read: null })).toBe('unknown')
  })

  it('cannot be told for a trade with no position ticket to match', () => {
    expect(signOf({ trade: { ...TRADE, mt5_position_ticket: null } })).toBe('unknown')
  })

  it('cannot be told on another day\'s page, nor before today\'s own read has answered', () => {
    const guard = (over: Partial<DayGuard>): DayGuard => ({
      alerts: { data: { alerts: [], pushes: [], telegram: [], telegram_skips: [], muted_today: [], ignored_news: [], guard: watching() }, error: null, loading: false, reload: () => undefined },
      weights: { state: 'none' }, live: true, ownRead: true, ...over,
    })
    expect(signOf({ status: todaysStatus(guard({})) })).toBe('live')
    expect(signOf({ status: todaysStatus(guard({ live: false })) })).toBe('unknown')
    expect(signOf({ status: todaysStatus(guard({ ownRead: false })) })).toBe('unknown')
  })

  it('is nothing on a trade the journal does not hold open — closed whole, or typed — whatever the read says', () => {
    expect(signOf({ settling: [{ closed_volume_lots_hundredths: 10 }] })).toBe('none')
    expect(signOf({ trade: { ...TRADE, mt5_ticket: null, mt5_position_ticket: null } })).toBe('none')
    // Part-closed is still held open: it keeps its sign.
    expect(signOf({ settling: [{ closed_volume_lots_hundredths: 4 }] })).toBe('live')
  })
})

describe('the sign, drawn', () => {
  const drawn = (sign: 'live' | 'unknown' | 'none', read: ReadState | null, language: 'en' | 'fa' = 'en'): string => renderToStaticMarkup(
    createElement(LanguageContext.Provider, { value: language },
      createElement(MtReadContext.Provider, { value: read === null ? null : { read, change: { known: false }, again: null } },
        createElement(LiveTradeSign, { sign }))))

  it('names its state in words with the read\'s time — the pulse for live, the unplugged plug for cannot be told', () => {
    const live = drawn('live', readOf(watching()))
    expect(live).toContain('data-live-sign="live"')
    expect(live).toContain('role="img"')
    expect(live).toContain(`aria-label="Open in MetaTrader — last read ${ISOLATED}"`)
    const unknown = drawn('unknown', readOf(watching(), STALE_AFTER_MS + 1))
    expect(unknown).toContain('data-live-sign="unknown"')
    expect(unknown).toContain(`aria-label="Its state in MetaTrader is not known now — last read ${ISOLATED}"`)
  })

  it('says MetaTrader is not answering when it is not, and has no time to say with no read', () => {
    expect(drawn('unknown', { shows: 'silent', lastAnswerAt: null })).toContain('aria-label="MetaTrader is not answering — its state is not known"')
    expect(drawn('unknown', null)).toContain('aria-label="Its state in MetaTrader is not known now"')
  })

  it('draws nothing for a trade the journal does not hold open', () => {
    expect(drawn('none', readOf(watching()))).toBe('')
  })

  it('speaks Farsi in Farsi', () => {
    expect(drawn('live', readOf(watching()), 'fa')).toContain(`aria-label="در متاتریدر باز است — آخرین خواندن ${ISOLATED}"`)
  })
})
