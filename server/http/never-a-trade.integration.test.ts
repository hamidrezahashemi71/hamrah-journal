import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { isClosable } from '../../shared/card-kinds/link.ts'
import { CARD_KIND_LIST, CARD_KINDS, kindRecordedFrom, kindSettledBy } from '../../shared/card-kinds/index.ts'
import { analyticsViewsSql, installAnalyticsViews } from '../analytics/install.ts'
import { readDayReviewInput } from './day-review-input.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER, latestRevisionId } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { createLiveCard } from '../repository/live-cards.ts'
import { makeAccount, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayFacts } from '../domain/day-review/facts.ts'
import { isPlan, isTrade } from '../domain/day-review/input.ts'

/**
 * **A #live is never a trade** (LIVE-1; `scope-warden`'s must-fix): it is a moment of one, filed beside it, and nothing
 * that counts trades may count it — not a registry predicate, not the analytics views the statistics page reads, not
 * the day review. `liveOf` is its own field precisely so that what reads `linkedFrom` as "a trade" stays blind to it.
 * Red-proof: `liveOf` folded into `linkedFrom` on the #live (every case red).
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

describe('a #live is never a trade', () => {
  it('is none of the registry’s trades, plans, closables or money', () => {
    const live = CARD_KINDS.LIVE
    expect(isTrade({ kind: live.id })).toBe(false)
    expect(isPlan({ kind: live.id })).toBe(false)
    expect(isClosable(live.id)).toBe(false)
    expect([kindRecordedFrom(live.id), kindSettledBy(live.id)]).toEqual([null, null])
    expect([live.balanceTerms, live.pnlTerms, live.linkedFrom, live.settles, live.drawnFrom]).toEqual([[], [], null, null, null])
    // The analytics views' kind lists are read off the same predicates: one trade kind, one plan kind, and neither a #live.
    expect(CARD_KIND_LIST.filter((kind) => isTrade({ kind: kind.id })).map((kind) => kind.id)).toEqual(['TRADE'])
    expect(analyticsViewsSql()).not.toContain("'LIVE'")
  })

  it('leaves the statistics’ trades and the day review’s trades as they were, with a #live beside its trade', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' }))
    const trade = createCard(temp.db, makeTradeCard(account.id, { body: 'Long.' }), BY_OWNER)
    updateCard(temp.db, trade.id, { body: 'Long.\nHigher low.' }, '2026-09-09T23:40:00+03:30', BY_OWNER)
    createLiveCard(temp.db, { trade, kind: 'LIVE', revisionId: latestRevisionId(temp.db, trade.id) ?? 0, body: 'Higher low.', at: '2026-09-09T23:40:00+03:30', day: trade.day, id: testId('live') })

    installAnalyticsViews(temp.db)
    expect(temp.db.prepare('SELECT card_id FROM v_trades_enriched').all()).toEqual([{ card_id: trade.id }])
    const input = readDayReviewInput(temp.db, account.id, trade.day, { state: 'unknown' })
    expect(input.cards).toHaveLength(2)
    expect(dayFacts(input).trades.rows.map((row) => row.card_id)).toEqual([trade.id])
  })
})
