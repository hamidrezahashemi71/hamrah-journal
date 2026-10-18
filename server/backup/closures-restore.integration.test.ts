import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { PlanClosure } from '../../shared/schemas/plan-closure.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { insertBrokerClosure, listAllClosures, withdrawPlan } from '../repository/plan-closures.ts'
import { makeAccount, makeCardOfKind, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **A closed plan stays closed across a backup and a restore** (day 23B-5, D-359; the warden's rule: coverage ships with
 * its writer). A restore replaces every card, and `plan_closures` cascades with them — left out of `journal.json`, one
 * restore would quietly reopen every plan the broker ended and every one he withdrew, and their risk would be back.
 */

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const NOW = new Date('2026-10-27T10:00:00+03:30')
const AT = '2026-10-06T18:00:00+03:30'
const BUY_STOP = 'ORDER:385836186'
const BROKER_ID = '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20'
const WITHDRAWN_ID = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f'

function journal() {
  const account = createAccount(temp.db, makeAccount({ opened_on: '2026-10-06' }))
  const plan = (overrides = {}) =>
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
      day: '2026-10-06', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 419_597, volume_lots_hundredths: 20,
      stop_price_scaled: null, target_price_scaled: null, ...overrides,
    }), { by: 'owner' })
  const held = plan({ mt5_ticket: BUY_STOP, plan_source: 'PENDING_ORDER' })
  const typed = plan()
  insertBrokerClosure(temp.db, {
    id: BROKER_ID, card_id: held.id, order_ticket: BUY_STOP, order_state: 'CANCELED', broker_time: '2026-10-06T16:33:56',
    closed_at: '2026-10-06T17:03:56+03:30', created_at: AT,
  }, { by: 'sync' })
  withdrawPlan(temp.db, typed.id, { id: WITHDRAWN_ID, at: AT }, { by: 'owner' })
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, held, typed, backUp, restore }
}

describe('closed plans across a restore', () => {
  it('are carried by a backup, with their evidence', () => {
    const { held, typed } = journal()
    expect(exportJournal(temp.db, NOW).plan_closures).toEqual([
      {
        id: BROKER_ID, card_id: held.id, source: 'BROKER', order_ticket: BUY_STOP, order_state: 'CANCELED',
        broker_time: '2026-10-06T16:33:56', closed_at: '2026-10-06T17:03:56+03:30', created_at: AT,
      },
      {
        id: WITHDRAWN_ID, card_id: typed.id, source: 'WITHDRAWN', order_ticket: null, order_state: null, broker_time: null,
        closed_at: AT, created_at: AT,
      },
    ])
  })

  it('come back closed — neither plan is open again after the restore', () => {
    const { account, backUp, restore } = journal()
    const before = listAllClosures(temp.db)
    const name = backUp()
    temp.db.prepare('DELETE FROM plan_closures').run()
    expect(listOpenPlans(temp.db, account.id)).toHaveLength(2)

    restore(name)
    expect(listAllClosures(temp.db)).toEqual(before)
    expect(listOpenPlans(temp.db, account.id)).toEqual([])
  })
})

describe('the backup validator and closures', () => {
  const account = makeAccount()
  const plan = makeCardOfKind(account.id, CARD_KINDS.PLAN, { mt5_ticket: BUY_STOP, plan_source: 'PENDING_ORDER', stop_price_scaled: null, target_price_scaled: null })
  const trade = makeTradeCard(account.id)
  const closure: PlanClosure = {
    id: BROKER_ID, card_id: plan.id, source: 'BROKER', order_ticket: BUY_STOP, order_state: 'CANCELED',
    broker_time: '2026-10-06T16:33:56', closed_at: '2026-10-06T17:03:56+03:30', created_at: AT,
  }
  const file = (closures: unknown[] | undefined) => ({
    format_version: 1, created_at: '2026-10-27T10:00:00+03:30', accounts: [account], cards: [plan, trade], card_images: [],
    ...(closures === undefined ? {} : { plan_closures: closures }),
  })
  const messages = (closures: unknown[]) => {
    const parsed = BackupSchema.safeParse(file(closures))
    return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message)
  }

  it('reads a file written before closures existed, and one that holds a valid closure', () => {
    expect(BackupSchema.safeParse(file(undefined)).success).toBe(true)
    expect(messages([closure])).toEqual([])
  })

  it('refuses, by name, a closure of a card not in the file, of a card that is not a plan, and of another order', () => {
    expect(messages([{ ...closure, card_id: '0b9e9bb5-3f45-4a6d-9a51-6d1d5f1f6a10' }])).toEqual([
      'a closure belongs to the card 0b9e9bb5-3f45-4a6d-9a51-6d1d5f1f6a10, which is not in this backup',
    ])
    expect(messages([{ ...closure, card_id: trade.id }])).toContain(`a closure belongs to ${trade.id}, which is not a plan`)
    expect(messages([{ ...closure, order_ticket: 'ORDER:1' }])).toEqual([`the plan ${plan.id} holds ${BUY_STOP}, not ORDER:1`])
  })

  it('refuses one plan closed twice, and one closure id twice', () => {
    expect(messages([closure, { ...closure, id: WITHDRAWN_ID }])).toEqual([`the plan ${plan.id} is closed twice in this backup — this backup is damaged`])
    expect(messages([closure, { ...closure }])).toContain(`the closure ${BROKER_ID} is in this backup twice — this backup is damaged`)
  })
})
