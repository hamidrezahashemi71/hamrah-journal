import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { insertExecutorOrder, listAllExecutorOrders } from '../repository/executor-orders.ts'
import { holdByHand, listAllHandHolds, releaseHandHold } from '../repository/plan-hand-holds.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0078 across a backup and a restore** (UX-11A2, D-1033): an order's own end and the order it replaced come back with
 * their rows, the plans he holds by hand with theirs — and a file from before 0078, which has none of it, restores every
 * order with neither and no plan held. A pair whose replacing order was written at an earlier instant (a clock stepped
 * back between the sends) comes back too: the pairs go in once every order is (data-integrity-reviewer's M1). The
 * pre-flight refuses, before anything is touched, an order replacing one that is not an order of its plan, an order
 * replaced twice, a loop, a plan held twice, and a hold of a card that is not a plan of its account. Red-proofed against
 * this file alone: the restore's second pass taken out (the pair comes back NULL); the pre-flight's refusal of a loop taken out.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-19T22:00:00+03:30')

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_440 }))
  const plan = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: '2026-11-19' }), BY_OWNER)
  const held = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: '2026-11-19' }), BY_OWNER)
  const note = createCard(temp.db, makeCard(account.id, { kind: 'NOTE', day: '2026-11-19', timeframe: null }), BY_OWNER)
  const first: ExecutorOrder = {
    id: 'r0000001', account_id: account.id, plan_card_id: plan.id, login: 96_440, status: 'REMOVED', refusal: null, retcode: 10_009,
    risk_minor: 5_200, expires_broker: '2026-11-19T15:00:00', order_ticket: 'ORDER:385816903', position_ticket: null,
    cancel_id: 'c0ffee01', cancel_reason: 'OWNER', cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: '2026-11-19T10:20:00.000Z', cancel_price: null, cancel_when: null,
    expiry_kind: 'SPECIFIED', ended_broker: '2026-11-19T12:20:03', ended_cause: null, expires_at: '2026-11-19T13:00:00.000Z', replaces: null,
    last_ack_n: 2, created_at: '2026-11-19T10:00:00.000Z', updated_at: '2026-11-19T10:20:04.000Z',
  }
  const second: ExecutorOrder = {
    ...first, id: 'r0000002', status: 'PLACED', order_ticket: 'ORDER:385816999', cancel_id: null, cancel_reason: null, cancel_at: null,
    expires_broker: '2026-11-19T17:30:00', ended_broker: null, expires_at: '2026-11-19T15:30:00.000Z', replaces: first.id, last_ack_n: 1, created_at: '2026-11-19T10:20:05.000Z', updated_at: '2026-11-19T10:20:07.000Z',
  }
  insertExecutorOrder(temp.db, first)
  insertExecutorOrder(temp.db, second)
  holdByHand(temp.db, held.id, '2026-11-19T09:00:00.000Z')
  releaseHandHold(temp.db, held.id, '2026-11-19T09:40:00.000Z')
  holdByHand(temp.db, plan.id, '2026-11-19T09:50:00.000Z')
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, plan, held, note, first, second, backUp, restore }
}

describe('0078 across a restore', () => {
  it('comes back exactly: each order’s end, the pair, and every hold as it stood', () => {
    const { first, second, backUp, restore } = journal()
    const holds = listAllHandHolds(temp.db)
    expect(holds).toHaveLength(2)
    const { name } = backUp()
    restore(name)
    expect(listAllExecutorOrders(temp.db)).toEqual([first, second])
    expect(listAllHandHolds(temp.db)).toEqual(holds)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0078 with no order’s end, no pair and no plan held', () => {
    const { first, second, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { executor_orders: Record<string, unknown>[]; plan_hand_holds?: unknown }
    parsed.executor_orders = parsed.executor_orders.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'expires_at' && key !== 'replaces')))
    delete parsed.plan_hand_holds
    fs.writeFileSync(file, JSON.stringify(parsed))
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db)).toEqual([{ ...first, expires_at: null }, { ...second, expires_at: null, replaces: null }])
    expect(listAllHandHolds(temp.db)).toEqual([])
  })

  it('a pair whose replacing order was written at an earlier instant — a clock stepped back — backs up and comes back', () => {
    const { first, second, backUp, restore } = journal()
    const earlier = '2026-11-19T09:59:00.000Z'
    temp.db.prepare('UPDATE executor_orders SET created_at = ?, updated_at = ? WHERE id = ?').run(earlier, earlier, second.id)
    const { name } = backUp()
    restore(name)
    expect(listAllExecutorOrders(temp.db)).toEqual([{ ...second, created_at: earlier, updated_at: earlier }, first])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses a pair that is not of the same plan, an order replaced twice, a loop, a plan held twice, a hold of no plan', () => {
    const { held, note, first, second } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [hold] = backup.plan_hand_holds ?? []
    if (hold === undefined) throw new Error('the journal above holds two')
    expect(BackupSchema.safeParse(backup).success).toBe(true)
    // The file's order is no rule: the pairs are put back once every order is in.
    expect(BackupSchema.safeParse({ ...backup, executor_orders: [second, first] }).success).toBe(true)
    expect(BackupSchema.safeParse({ ...backup, executor_orders: [{ ...first, replaces: second.id }, second] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, executor_orders: [first, { ...second, plan_card_id: held.id }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, executor_orders: [first, second, { ...second, id: 'r0000003' }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, plan_hand_holds: [hold, hold] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, plan_hand_holds: [{ ...hold, card_id: note.id }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, plan_hand_holds: [{ ...hold, released_at: '2026-11-19T08:00:00.000Z' }] }).success).toBe(false)
  })
})
