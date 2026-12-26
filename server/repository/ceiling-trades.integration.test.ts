import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { brokerMidnight, DAY_SECONDS } from '../../shared/broker-day.ts'
import { CEILING_CASES, CEILING_INSTRUMENTS, ceilingInputOf } from '../../shared/live-guard/fixtures/ceiling-cases.ts'
import { ceilingsOf } from '../../shared/live-guard/ceiling.ts'
import { brokerWeekStart } from '../../shared/live-guard/week-kill.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { seedCeilingCase } from '../test-support/ceiling-day.ts'
import { INSTANT, makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { listClosedTradesSince } from './ceiling-trades.ts'
import { createCard } from './cards.ts'
import { deleteCard } from './deleted-cards.ts'
import { listUnendedOrders } from './executor-orders.ts'

/**
 * SIZE-CEIL-1 (D-1253): the closed trades a ceiling counts, read from cards. The equality test's cases are written into a
 * journal and read back, so the pure input `ceiling.protocol.test.ts` judges is what the journal itself hands over.
 */
const DAY = brokerMidnight('2026-12-26')
const MONDAY = brokerWeekStart(DAY)
const INSTRUMENTS = new Map(Object.entries(CEILING_INSTRUMENTS))
let temp: TempDb
beforeEach(() => { temp = makeTempDb('none') })
afterEach(() => { temp.cleanup() })

describe('the equality test’s journal, read back', () => {
  it.each(CEILING_CASES.map((one) => [one.id, one] as const))('%s hands the ceiling the same trades and orders', (_id, one) => {
    const accountId = seedCeilingCase(temp.db, one, DAY)
    const pure = ceilingInputOf(one, DAY)
    const read = { ...pure, closed: listClosedTradesSince(temp.db, accountId, MONDAY, INSTRUMENTS), orders: listUnendedOrders(temp.db, accountId) }
    expect(read.closed).toEqual(pure.closed)
    expect(ceilingsOf(read)).toEqual(ceilingsOf(pure))
  })
})

describe('the closed trades since a broker time', () => {
  function journal() {
    const accountId = createAccount(temp.db, makeAccount({ name: 'Ceiling' })).id
    seedInstruments(accountId)
    const card = (one: Card): Card => createCard(temp.db, one, { by: 'system' })
    const trade = (more: Partial<Card> = {}): Card => card(makeTradeCard(accountId, { mt5_broker_time: '2026-12-22T10:00:00', commission_minor: -30, ...more }))
    const close = (of: Card, at: string | null, loss_minor: number, more: Partial<Card> = {}): Card =>
      card(makeResultCard(accountId, { settles_card_id: of.id, mt5_broker_time: at, mt5_ticket: at === null ? null : `DEAL:${String((serial += 1))}`, loss_minor, ...more }))
    const read = (from = MONDAY) => listClosedTradesSince(temp.db, accountId, from, INSTRUMENTS)
    return { accountId, trade, close, read }
  }
  let serial = 910_000_000
  const seedInstruments = (accountId: string): void => {
    temp.db.prepare(`INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
      VALUES (?, 'XAUUSD', 100, 10000, 1, 1, 'SEEDED', ?, ?)`).run(accountId, INSTANT, INSTANT)
  }

  it('gives a trade closed in parts whole: every close and its own commission, at its last close', () => {
    const { trade, close, read } = journal()
    const one = trade({ swap_minor: -5 })
    // Its first part closed the week before: it is this week's trade, and its net is all of it. 4.71 at 0.02 lot risks 9.42.
    // The trade's own −0.05 swap counts. The −0.08 is the result's own note: already inside its net (D-332), so never counted a second time.
    close(one, '2026-12-18T12:00:00', 400)
    close(one, '2026-12-23T12:00:00', 512, { swap_minor: -8 })
    expect(read()).toEqual([{ symbol: 'XAUUSD', direction: 'LONG', closed_broker_unix: DAY - 3 * DAY_SECONDS + 12 * 3600, net_minor: -947, r_hundredths: -101 }])
  })

  it('takes a close at Monday’s first second in, and leaves the second before it out', () => {
    const { trade, close, read } = journal()
    close(trade(), '2026-12-21T00:00:00', 100)
    close(trade(), '2026-12-20T23:59:59', 200)
    expect(read().map((one) => one.net_minor)).toEqual([-130])
  })

  it('counts no open trade, no close with no broker stamp, and nothing of another account', () => {
    const { trade, close, read } = journal()
    trade()
    close(trade(), null, 100)
    const other = journal()
    other.close(other.trade(), '2026-12-23T12:00:00', 100)
    expect(read()).toEqual([])
    expect(other.read()).toHaveLength(1)
  })

  it('counts nothing he deleted: neither a trade in the bin, nor one whose only result is', () => {
    const { accountId, trade, close, read } = journal()
    const [binned, unsettled] = [trade(), trade()]
    close(binned, '2026-12-23T12:00:00', 100)
    const result = close(unsettled, '2026-12-23T13:00:00', 200)
    expect(read()).toHaveLength(2)
    deleteCard(temp.db, binned.id, INSTANT)
    deleteCard(temp.db, result.id, INSTANT)
    expect(read()).toEqual([])
    expect(accountId).not.toBe('')
  })

  it('has no R for a trade with no stop when set, and still its net', () => {
    const { trade, close, read } = journal()
    close(trade({ stop_price_scaled: null, target_price_scaled: null }), '2026-12-23T12:00:00', 100)
    expect(read()).toMatchObject([{ net_minor: -130, r_hundredths: null }])
  })
})
