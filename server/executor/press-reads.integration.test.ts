import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { pendingFactsOf } from './press-reads.ts'

/**
 * **The ledger's half of what is waiting at a press** (RISK-FRAME-1 session 2, D-1209; the plan's §1.4): another plan's order
 * still SENT in its window, at its ledger risk, by its plan's symbol and side — and every ticket this plan's own orders ever
 * had, a replace's old one too, so S4, S5 and S10 never count them. Nothing here reads MetaTrader.
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000)
const at = (minutes: number): string => new Date(NOW.getTime() + minutes * 60_000).toISOString()
const READ = { state: 'read', login: LOGIN, orders: [], positions: [] } as const

let temp: TempDb
let account: Account

beforeEach(() => {
  temp = makeTempDb()
  account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
})
afterEach(() => { temp.cleanup() })

const plan = (more: Partial<Card> = {}): Card => createCard(temp.db, makeCard(account.id, {
  kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000,
  volume_lots_hundredths: 5, day: '2026-10-12', occurred_at: '2026-10-12T11:00:00+03:30', ...more,
}), BY_OWNER)

let serial = 0
const order = (planId: string, more: Partial<ExecutorOrder>): ExecutorOrder => insertExecutorOrder(temp.db, {
  id: `wait${String(++serial).padStart(4, '0')}`, account_id: account.id, plan_card_id: planId, login: LOGIN, status: 'SENT', refusal: null, retcode: null, risk_minor: 5_200,
  expires_broker: '2026-10-12T13:00:00', order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null,
  cancel_retcode: null, cancel_try: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null,
  expiry_kind: 'SPECIFIED', ended_broker: null, ended_cause: null, expires_at: at(60), replaces: null, last_ack_n: 0, created_at: at(-1), updated_at: at(-1), ...more,
})

describe('the ledger’s half of what is waiting', () => {
  it('counts another plan’s order still SENT in its window, at its ledger risk, by its plan’s symbol and side', () => {
    const mine = plan()
    const other = plan({ direction: 'SHORT', stop_price_scaled: 416_000, target_price_scaled: 413_000 })
    const sent = order(other.id, { risk_minor: 10_947 })
    expect(pendingFactsOf(temp.db, mine, account, NOW, READ)).toEqual({
      read: READ, unanswered: [{ id: sent.id, symbol: 'XAUUSD', direction: 'SHORT', risk_minor: 10_947 }], own_tickets: [],
    })
  })

  it('leaves out one placed (MetaTrader’s list has it), one ended, one past its window, and this plan’s own', () => {
    const mine = plan()
    const other = plan()
    order(other.id, { status: 'PLACED', order_ticket: 'ORDER:385816903' })
    order(other.id, { status: 'REMOVED', order_ticket: 'ORDER:385816904', ended_broker: '2026-10-12T11:50:00' })
    order(other.id, { created_at: at(-200), updated_at: at(-200), expires_at: at(-120) })
    order(mine.id, {})
    expect(pendingFactsOf(temp.db, mine, account, NOW, READ).unanswered).toEqual([])
  })

  it('names every ticket this plan’s own orders ever had — a replace’s old order too — and no other plan’s', () => {
    const mine = plan()
    const other = plan()
    order(mine.id, { status: 'REMOVED', order_ticket: 'ORDER:385816901', ended_broker: '2026-10-12T11:30:00', created_at: at(-40), updated_at: at(-40) })
    order(mine.id, { status: 'PLACED', order_ticket: 'ORDER:385816902', created_at: at(-20), updated_at: at(-20) })
    order(other.id, { status: 'PLACED', order_ticket: 'ORDER:385816903' })
    expect([...pendingFactsOf(temp.db, mine, account, NOW, READ).own_tickets].sort()).toEqual(['ORDER:385816901', 'ORDER:385816902'])
  })
})
