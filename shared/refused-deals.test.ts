import { describe, expect, it } from 'vitest'

import { DEALS } from '../server/test-support/deals-snapshot.ts'
import { openingDeposits } from './reconcile/opening-deposits.ts'
import { pyramidsWhereReadable, readRefusalsOf, tradeStampsOf, withoutRefusedPositions } from './refused-deals.ts'
import { DealsSnapshotSchema, type DealsSnapshot } from './schemas/deal.ts'

/** D-518: a deal the connector refused, against his own 2026-10-06 — gold 0.01 in and out, US30 in, gold 0.15 in and out. */

const REFUSED_CLOSE = { ticket: 'DEAL:342001982', symbol: 'XAUUSD', position_id: 385_735_537, broker_time_unix: 1_791_286_945, detail: 'volume 0.015 lots is not a whole hundredth of a lot' }
/** As the connector answers it: the refused deal is not among the deals; its position's opening still is. */
const READ: DealsSnapshot = { ...DEALS, deals: DEALS.deals.filter((deal) => deal.ticket !== REFUSED_CLOSE.ticket), deals_refused: [REFUSED_CLOSE] }

describe('withoutRefusedPositions', () => {
  it('holds back every deal of the refused deal’s position, and no other', () => {
    expect(withoutRefusedPositions(READ).deals.map((deal) => deal.ticket)).toEqual(['DEAL:342046468', 'DEAL:342074340', 'DEAL:342133428'])
  })

  it('keeps the refusal on the snapshot, so it can be named', () => {
    expect(withoutRefusedPositions(READ).deals_refused).toEqual([REFUSED_CLOSE])
  })

  it('is the same reading when nothing was refused', () => {
    expect(withoutRefusedPositions(DEALS)).toBe(DEALS)
  })

  it('holds nothing back for a refused deal that names no position', () => {
    const none = { ...DEALS, deals_refused: [{ ...REFUSED_CLOSE, position_id: 0 }] }
    expect(withoutRefusedPositions(none).deals).toEqual(DEALS.deals)
  })
})

describe('tradeStampsOf', () => {
  it('still counts the trades that were held back, the refused one and the rest of its position', () => {
    const held = withoutRefusedPositions(READ)
    expect(held.withheld_times).toEqual([1_791_286_945, 1_791_286_533])
    expect(tradeStampsOf(held).map((row) => row.broker_time_unix).sort()).toEqual(DEALS.deals.map((deal) => deal.broker_time_unix).sort())
  })

  /** His ten deposits are the initial balance because they came before his first trade — which is the position held back. */
  it('keeps his ten opening deposits covered when his first trade is the one held back, and a later deposit out of them', () => {
    const later = { ticket: 'DEAL:341999999', broker_time_unix: 1_791_290_000, amount_minor: 50_000 }
    const held = withoutRefusedPositions({ ...READ, balance_deals: [...READ.balance_deals, later] })
    const judged = openingDeposits({
      balanceDeals: held.balance_deals, deals: tradeStampsOf(held), openedOn: '2026-10-06', initialBalanceMinor: 1_000_000, dayOf: null, readsTheOpening: true,
    })
    expect([judged.covered.length, judged.unmatchedOpening, judged.uncovered]).toEqual([10, [], [later]])
  })
})

describe('the wire', () => {
  it('reads a connector from before 2026-10-13, which sends no such key, as one that refused nothing', () => {
    const older: Record<string, unknown> = { ...DEALS }
    delete older.deals_refused
    expect(DealsSnapshotSchema.parse(older).deals_refused).toEqual([])
  })

  it('refuses a refusal that is not a deal’s', () => {
    expect(DealsSnapshotSchema.safeParse({ ...DEALS, deals_refused: [{ ...REFUSED_CLOSE, ticket: 'ORDER:1' }] }).success).toBe(false)
  })
})

describe('pyramidsWhereReadable', () => {
  it('is unknown for every position of a symbol one of whose deals was refused, and unchanged for another symbol', () => {
    const legs = pyramidsWhereReadable(withoutRefusedPositions(READ))
    expect(legs.get(385_816_903)).toEqual({ state: 'unknown' })
    expect(legs.get(385_787_639)).toEqual({ state: 'leg', pyramid_id: 'DEAL:342046468', leg_index: 1 })
  })

  it('is the deals’ own answer when nothing was refused', () => {
    expect(pyramidsWhereReadable(DEALS).get(385_816_903)).toEqual({ state: 'leg', pyramid_id: 'DEAL:342074340', leg_index: 1 })
  })
})

describe('readRefusalsOf', () => {
  it('names the deals first and then the orders, each by ticket with the connector’s sentence', () => {
    const order = { ticket: 'ORDER:9', symbol: 'GBPJPY', reason: 'symbol-unreadable' as const, detail: '' }
    expect(readRefusalsOf({ ...READ, orders_refused: [order] })).toEqual([
      { ticket: 'DEAL:342001982', symbol: 'XAUUSD', refusal: { reason: 'deal-unconvertible', detail: REFUSED_CLOSE.detail } },
      { ticket: 'ORDER:9', symbol: 'GBPJPY', refusal: { reason: 'symbol-unreadable', detail: '' } },
    ])
  })
})
