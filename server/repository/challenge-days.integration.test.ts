import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from './accounts.ts'
import { recordAlert } from './alert-events.ts'
import { createCard } from './cards.ts'
import { firstPropBreach, listTradingDays } from './challenge-days.ts'
import { deleteCard } from './deleted-cards.ts'
import { INSTANT, makeAccount, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **What the challenge tracker reads** (PROP-2, D-677): the trading days — broker days with a closed position — and the
 * guard's first breach of the firm's ceilings.
 *
 * Red-proofs, each against this file alone: a trade with no result counted as a day; a deleted result counted; the
 * result's day tab read instead of MetaTrader's broker date; a R30 row that only reached level 3 taken as a breach —
 * each turned a case below red.
 */
let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount()).id
})
afterEach(() => { temp.cleanup() })

let sort = 0
const trade = (day: string) => createCard(temp.db, makeTradeCard(accountId, { day, sort_index: (sort += 1) }), { by: 'owner' })
const result = (day: string, settles: string, more: Parameters<typeof makeResultCard>[1] = {}) =>
  createCard(temp.db, makeResultCard(accountId, { day, settles_card_id: settles, sort_index: (sort += 1), ...more }), 'as-recorded')

describe('the trading days', () => {
  it('counts a broker day with a closed position, and not one of open positions only', () => {
    result('2026-10-26', trade('2026-10-26').id)
    trade('2026-10-27') // still open: no result
    const held = trade('2026-10-27')
    result('2026-10-28', held.id) // opened the 27th, closed the 28th: the 28th is the trading day
    expect(listTradingDays(temp.db, accountId)).toEqual(['2026-10-26', '2026-10-28'])
  })

  it('is each day once, two closes or one', () => {
    const one = trade('2026-10-26')
    result('2026-10-26', one.id)
    result('2026-10-26', one.id)
    expect(listTradingDays(temp.db, accountId)).toEqual(['2026-10-26'])
  })

  it('takes the broker’s date of the exit when MetaTrader stamped one', () => {
    // Closed at 23:40 broker time on the 26th — his 00:10 of the 27th, so filed under the 27th's tab.
    result('2026-10-27', trade('2026-10-26').id, { mt5_broker_time: '2026-10-26T23:40:00' })
    expect(listTradingDays(temp.db, accountId)).toEqual(['2026-10-26'])
  })

  it('leaves out a deleted result, and a result of a deleted trade', () => {
    const gone = result('2026-10-26', trade('2026-10-26').id)
    deleteCard(temp.db, gone.id, INSTANT)
    const deletedTrade = trade('2026-10-27')
    result('2026-10-27', deletedTrade.id)
    deleteCard(temp.db, deletedTrade.id, INSTANT)
    expect(listTradingDays(temp.db, accountId)).toEqual([])
  })
})

describe('the first breach', () => {
  const alert = (rule: string, state: string, day: string, at: string, subject = '') =>
    recordAlert(temp.db, {
      id: testId('alert'), account_id: accountId, rule, level: 3, subject, step: 0, broker_day: day,
      broker_time: `${day}T10:00:00`, day, occurred_at: at, measured: { state },
    })

  it('is the earliest R30 or R31 row that moved to breach — not a level 3 short of it', () => {
    alert('R31', 'l3', '2026-10-26', '2026-10-26T10:00:00+03:30')
    expect(firstPropBreach(temp.db, accountId)).toBeNull()
    alert('R31', 'breach', '2026-10-28', '2026-10-28T10:00:00+03:30')
    alert('R30', 'breach', '2026-10-27', '2026-10-27T10:00:00+03:30')
    expect(firstPropBreach(temp.db, accountId)).toEqual({ rule: 'R30', broker_day: '2026-10-27' })
  })

  it('ignores another rule’s breach', () => {
    alert('R27', 'breach', '2026-10-26', '2026-10-26T10:00:00+03:30')
    expect(firstPropBreach(temp.db, accountId)).toBeNull()
  })
})
