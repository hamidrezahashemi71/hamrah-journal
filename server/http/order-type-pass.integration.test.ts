import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DayOrder } from '../../shared/schemas/day-order.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { makeAccount, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from '../repository/accounts.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { fillOrderTypesOf } from './order-type-pass.ts'

/**
 * **Old trades take their order type from a later read of their day** (GREEN-4, D-983; the owner's ruling: past trades
 * filled from the terminal's history). Blank-only, by the deal's own ticket, on the account bound to the login read.
 * Red-proof, against this file alone: `order_type IS NULL` taken out of `card-order-type.ts` — the LIMIT he already
 * had was overwritten.
 */
const LOGIN = DEALS.account.number
const NOW = new Date('2026-11-13T10:00:00Z')
const OWNER = { by: 'owner' } as const

const filled = (order: number, placed: DayOrder['placed_type']): DayOrder => ({
  ticket: `ORDER:${String(order)}`, symbol: 'XAUUSD', placed_type: placed, direction: 'LONG', state: 'FILLED', setup_unix: 1_791_297_000,
  done_unix: 1_791_297_973, position_id: order, volume_lots_hundredths: 15, price_scale: 100, entry_scaled: null, stop_scaled: null, target_scaled: null,
})
/** His 10-06: the gold 0.15 opened by a Buy Stop, US30 at market, the gold 0.01's order not returned. */
const READ = { login: LOGIN, deals: DEALS.deals, orders: [...DEALS.orders, filled(385_816_903, 'BUY_STOP'), filled(385_787_639, 'BUY')] }

let temp: TempDb
let account: { id: string; mt5_account_number: number | null }

beforeEach(() => {
  temp = makeTempDb()
  account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
})
afterEach(() => {
  temp.cleanup()
})

const trade = (ticket: string | null, orderType: 'MARKET' | 'STOP' | 'LIMIT' | null = null): string =>
  createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: ticket, order_type: orderType }), OWNER).id

describe('the blank-only order-type pass', () => {
  it('stamps a blank trade from the read, keeps a type already there, and leaves an unread order and a typed trade alone', () => {
    const old = trade('DEAL:342074340')
    const kept = trade('DEAL:342046468', 'LIMIT')
    const unread = trade('DEAL:341997839')
    const typed = trade(null)

    expect(fillOrderTypesOf(temp.db, account, READ, NOW)).toBe(1)
    expect([old, kept, unread, typed].map((id) => getCard(temp.db, id)?.order_type)).toEqual(['STOP', 'LIMIT', null, null])
    expect(listRevisions(temp.db, old)[0]).toMatchObject({ actor: 'sync', changes: [{ field: 'order_type', from: null, to: 'STOP' }] }) // newest first
  })

  it('writes nothing on a second read of the same day, nor for another login', () => {
    const old = trade('DEAL:342074340')
    expect(fillOrderTypesOf(temp.db, account, { ...READ, login: LOGIN + 1 }, NOW)).toBe(0)
    expect(getCard(temp.db, old)?.order_type).toBeNull()
    expect(fillOrderTypesOf(temp.db, account, READ, NOW)).toBe(1)
    expect(fillOrderTypesOf(temp.db, account, READ, NOW)).toBe(0)
    expect(listRevisions(temp.db, old)).toHaveLength(2)
  })
})
