import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { insertExecutorOrder, listAllExecutorOrders } from '../repository/executor-orders.ts'
import { listAllSettlements, settleFound, settleNotPlaced } from '../repository/executor-settles.ts'
import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import { listAllPlanSweeps, putBackPlanSweep } from '../repository/plan-sweeps.ts'
import { makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0044 across a backup and a restore** (EXEC-1, PLAN-SWEEP): the executor's ledger and the sweep's decisions cascade
 * with the account and are put back after their cards — a backup that left either out would lose it at the first
 * restore. A file from before 0044 holds neither, and restores with none.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_440 }))
  const plan = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: '2026-10-22' }), BY_OWNER)
  const old = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: '2026-10-21' }), BY_OWNER)
  const order: ExecutorOrder = {
    id: 'k3f9x2ab', account_id: account.id, plan_card_id: plan.id, login: 96_440, status: 'FILLED', refusal: null, retcode: 10_009,
    risk_minor: 5_200, expires_broker: '2026-10-22T12:52:00', order_ticket: 'ORDER:385816903', position_ticket: 'POSITION:385816903',
    cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 2, created_at: '2026-10-22T08:22:04.000Z', updated_at: '2026-10-22T08:40:00.000Z',
  }
  insertExecutorOrder(temp.db, order)
  putBackPlanSweep(temp.db, { card_id: old.id, account_id: account.id, broker_day: '2026-10-22', choice: 'MISSED', actor: 'system', at: '2026-10-21T21:00:05.000Z' })
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, plan, old, order, backUp, restore }
}

describe('0044 across a restore', () => {
  it('comes back exactly: a row written after the backup is gone', () => {
    const { account, plan, order, backUp, restore } = journal()
    const sweeps = listAllPlanSweeps(temp.db)
    const { name } = backUp()
    insertExecutorOrder(temp.db, { ...order, id: 'z0000001', status: 'SENT', position_ticket: null, order_ticket: null, last_ack_n: 0 })
    putBackPlanSweep(temp.db, { card_id: plan.id, account_id: account.id, broker_day: '2026-10-23', choice: 'KEPT', actor: 'owner', at: '2026-10-23T05:00:00.000Z' })

    restore(name)

    expect(listAllExecutorOrders(temp.db)).toEqual([order])
    expect(listAllPlanSweeps(temp.db)).toEqual(sweeps)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('is refused, touching nothing, while the journal holds a live order the file does not (M4)', () => {
    const { plan, order, backUp, restore } = journal()
    const { name } = backUp()
    const live = { ...order, id: 'z0000002', plan_card_id: plan.id, status: 'PLACED' as const, position_ticket: null, last_ack_n: 1, created_at: '2026-10-27T06:20:00.000Z', updated_at: '2026-10-27T06:20:01.000Z' }
    insertExecutorOrder(temp.db, live)
    expect(() => restore(name)).toThrow(/still live in MetaTrader and not in this backup \(z0000002\)/)
    expect(listAllExecutorOrders(temp.db).map((row) => row.id).sort()).toEqual(['k3f9x2ab', 'z0000002'])
    // Once its window has passed it holds nothing, and the restore goes ahead.
    insertExecutorOrder(temp.db, { ...live, id: 'z0000003', created_at: '2026-10-27T04:00:00.000Z' })
    temp.db.prepare("UPDATE executor_orders SET status = 'REMOVED' WHERE id = 'z0000002'").run()
    expect(() => restore(name)).not.toThrow()
  })

  it('restores a backup from before 0044 with neither', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { executor_orders, plan_sweeps, ...before0044 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect((executor_orders as unknown[]).length).toBe(1)
    expect((plan_sweeps as unknown[]).length).toBe(1)
    const rows = (before0044.account_guard_settings ?? []) as Record<string, unknown>[]
    before0044.account_guard_settings = rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'executor_enabled' && key !== 'stale_plans')))
    expect(BackupSchema.safeParse(before0044).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0044))

    restore(stored.name)

    expect(listAllExecutorOrders(temp.db)).toEqual([])
    expect(listAllPlanSweeps(temp.db)).toEqual([])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  /** 0073 (UX-9): a cancel's moment comes back with its row; a file from before 0073, which has no such key, restores NULL. */
  it('brings a cancel’s moment back, and restores a file from before 0073 with none', () => {
    const { order, backUp, restore } = journal()
    const cancelled = { ...order, id: 'c0000001', status: 'REMOVED' as const, position_ticket: null, cancel_id: 'c0ffee01', cancel_reason: 'OWNER' as const, cancel_at: '2026-10-22T08:30:00.000Z' }
    insertExecutorOrder(temp.db, cancelled)
    const stored = backUp()
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db).find((row) => row.id === cancelled.id)).toEqual(cancelled)

    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { executor_orders: Record<string, unknown>[] }
    parsed.executor_orders = parsed.executor_orders.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'cancel_at')))
    fs.writeFileSync(file, JSON.stringify(parsed))
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db).find((row) => row.id === cancelled.id)).toEqual({ ...cancelled, cancel_at: null })
  })

  it('brings a refused cancel’s code back, and restores a file from before 0083 with none (EXEC-CANCEL-1, D-1088)', () => {
    const { order, backUp, restore } = journal()
    const refused = {
      ...order, id: 'c0000002', status: 'PLACED' as const, retcode: null, position_ticket: null, cancel_id: 'dis3h3h1', cancel_reason: 'OWNER' as const,
      cancel_at: '2026-10-22T08:30:00.000Z', cancel_refusal: 'SEND_FAILED' as const, cancel_retcode: 10_031,
    }
    insertExecutorOrder(temp.db, refused)
    const stored = backUp()
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db).find((row) => row.id === refused.id)).toEqual(refused)

    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { executor_orders: Record<string, unknown>[] }
    parsed.executor_orders = parsed.executor_orders.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'cancel_retcode')))
    fs.writeFileSync(file, JSON.stringify(parsed))
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db).find((row) => row.id === refused.id)).toEqual({ ...refused, cancel_retcode: null })
  })

  /**
   * 0085 (EXEC-CANCEL-2, D-1100): a journal chain at its third try comes back at its third — a restore that reset it to
   * NULL would allow up to three more files and a second "gave up" window (data-integrity-reviewer's minor 2 on 0085); a
   * file from before 0085, which has no key, restores the try as NULL.
   */
  it('brings the journal’s try back with its row, and restores a file from before 0085 with none', () => {
    const { order, backUp, restore } = journal()
    const trying = {
      ...order, id: 'c0000003', status: 'PLACED' as const, retcode: null, position_ticket: null, cancel_id: 'pc000003', cancel_reason: 'PLAN_CLOSED' as const,
      cancel_at: '2026-10-22T08:30:45.441Z', cancel_refusal: 'SEND_FAILED' as const, cancel_retcode: 10_031, cancel_try: 3,
    }
    insertExecutorOrder(temp.db, trying)
    const stored = backUp()
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db).find((row) => row.id === trying.id)).toEqual(trying)

    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { executor_orders: Record<string, unknown>[] }
    parsed.executor_orders = parsed.executor_orders.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'cancel_try')))
    fs.writeFileSync(file, JSON.stringify(parsed))
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db).find((row) => row.id === trying.id)).toEqual({ ...trying, cancel_try: null, part: null, part_of: null })
  })

  /**
   * 0074 (UX-10C): his level, how the time was kept, an end's moment and its cause come back with their row; a file
   * from before 0074, which has none of the five keys, restores each as NULL.
   */
  it('brings his conditions and an end’s cause back, and restores a file from before 0074 with none', () => {
    const { order, backUp, restore } = journal()
    const removed = {
      ...order, id: 'p0000001', status: 'REMOVED' as const, position_ticket: null, cancel_price: '4101.20', cancel_when: 'GE' as const,
      expiry_kind: 'SPECIFIED' as const, ended_broker: '2026-10-22T12:31:07', ended_cause: 'PRICE' as const,
    }
    insertExecutorOrder(temp.db, removed)
    const stored = backUp()
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db).find((row) => row.id === removed.id)).toEqual(removed)

    const file = path.join(stored.directory, 'journal.json')
    const fiveKeys = new Set(['cancel_price', 'cancel_when', 'expiry_kind', 'ended_broker', 'ended_cause'])
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { executor_orders: Record<string, unknown>[] }
    parsed.executor_orders = parsed.executor_orders.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !fiveKeys.has(key))))
    fs.writeFileSync(file, JSON.stringify(parsed))
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db).find((row) => row.id === removed.id)).toEqual({
      ...removed, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null,
    })
  })

  /**
   * 0086 (EXEC-SENT-1, D-1102): a settled doubt's three columns and every decision come back with their order; a file from
   * before 0086, which has neither, restores the order unsettled and no decision; a decision naming an order the file
   * does not hold as a doubt, or listed twice, is refused before anything is touched.
   */
  it('brings a settled doubt and its decisions back, restores a file from before 0086 with none, and refuses a stray decision', () => {
    const { order, backUp, restore } = journal()
    const doubt = { ...order, id: 'wrns80gb', status: 'REFUSED' as const, refusal: 'SEND_FAILED' as const, retcode: 10_031, order_ticket: null, position_ticket: null }
    insertExecutorOrder(temp.db, doubt)
    insertExecutorOrder(temp.db, { ...doubt, id: 'umb3jene' })
    const common = { n: doubt.last_ack_n, from: 'SEND_FAILED', definite: DEFINITE_REFUSALS } as const
    settleNotPlaced(temp.db, { ...common, id: 'umb3jene', at: '2026-10-26T08:00:00.000Z', readAt: null, by: 'OWNER' })
    settleFound(temp.db, { ...common, id: 'wrns80gb', at: '2026-10-26T08:00:00.000Z', readAt: '2026-10-26T07:59:58.000Z', by: 'JOURNAL', status: 'EXPIRED', ticket: 'ORDER:405771851', position: null, endedBroker: '2026-10-22T13:57:00' })
    const settled = listAllExecutorOrders(temp.db)
    const decisions = listAllSettlements(temp.db)
    expect(decisions).toHaveLength(2)
    const stored = backUp()
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db)).toEqual(settled)
    expect(listAllSettlements(temp.db)).toEqual(decisions)

    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { executor_orders: Record<string, unknown>[] }
    const SINCE_0086 = ['doubt', 'settled_by', 'settled_at']
    // A file from before 0086 could not hold a found row: it held the EA's refusal, which is what it restores.
    const unsettled = parsed.executor_orders
      .map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !SINCE_0086.includes(key))))
      .map((row) => (row.id === 'wrns80gb' ? { ...row, status: 'REFUSED', refusal: 'SEND_FAILED', order_ticket: null, ended_broker: '2026-10-22T13:06:21' } : row))
    const before0086: Record<string, unknown> = { ...parsed, executor_orders: unsettled }
    delete before0086['executor_settlements']
    fs.writeFileSync(file, JSON.stringify(before0086))
    restore(stored.name)
    expect(listAllExecutorOrders(temp.db).filter((row) => row.doubt !== null || row.settled_by !== null)).toEqual([])
    expect(listAllSettlements(temp.db)).toEqual([])

    const backup = exportJournal(temp.db, NOW)
    const [decision] = decisions
    if (decision === undefined) throw new Error('two decisions above')
    expect(BackupSchema.safeParse({ ...backup, executor_settlements: [decision] }).success).toBe(false) // its order holds no doubt now
    settleNotPlaced(temp.db, { ...common, id: 'umb3jene', at: '2026-10-26T08:00:00.000Z', readAt: null, by: 'OWNER' })
    const again = exportJournal(temp.db, NOW)
    const [mine] = again.executor_settlements ?? []
    if (mine === undefined) throw new Error('the decision above')
    expect(BackupSchema.safeParse(again).success).toBe(true)
    expect(BackupSchema.safeParse({ ...again, executor_settlements: [mine, mine] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...again, executor_settlements: [{ ...mine, order_id: 'ghost001' }] }).success).toBe(false)
  })

  it('refuses an order twice, an order of a plan of another account, a sweep twice, or a sweep of an account it does not hold', () => {
    journal()
    const other = createAccount(temp.db, makeAccount({ name: 'other' }))
    const strange = createCard(temp.db, makeCard(other.id, { kind: 'PLAN' }), BY_OWNER)
    const backup = exportJournal(temp.db, NOW)
    const [order] = backup.executor_orders ?? []
    const [sweep] = backup.plan_sweeps ?? []
    if (order === undefined || sweep === undefined) throw new Error('the journal above holds one of each')
    expect(BackupSchema.safeParse(backup).success).toBe(true)
    expect(BackupSchema.safeParse({ ...backup, executor_orders: [order, order] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, executor_orders: [{ ...order, plan_card_id: strange.id }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, plan_sweeps: [sweep, sweep] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, plan_sweeps: [{ ...sweep, account_id: testId('ghost') }] }).success).toBe(false)
  })
})
