import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { insertExecutorOrder, listAllExecutorOrders } from '../repository/executor-orders.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0096 across a backup and a restore** (PLAN-PARTS-2, D-1235): a plan's second target and first half's lots come back
 * with it, and its two orders come back a pair **whatever order the file lists them in** — both are written at one
 * instant, so the file sorts them by a random id. A file from before 0096 restores one-target plans and orders of no half.
 * The pre-flight refuses, before anything is touched, a second half whose first is missing, is not a first half or is
 * another plan's, and a first half with two.
 *
 * Red-proofed against this file alone: the halves put back in the first pass; `putBackPart`'s pass taken out; the
 * pre-flight's `partIssues` taken out.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-12-26T22:00:00+03:30')
const FIGURES = { kind: 'PLAN', day: '2026-12-26', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000, volume_lots_hundredths: 17 } as const

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_440 }))
  const plan = createCard(temp.db, makeCard(account.id, { ...FIGURES, target2_price_scaled: 417_000, part1_lots_hundredths: 9 }), BY_OWNER)
  const other = createCard(temp.db, makeCard(account.id, FIGURES), BY_OWNER)
  const at = '2026-12-26T10:00:00.000Z'
  // The second half's id sorts before the first's, so the backup lists it first.
  const half1: ExecutorOrder = {
    id: 'zzfirst1', account_id: account.id, plan_card_id: plan.id, login: 96_440, status: 'PLACED', refusal: null, retcode: 10_009,
    risk_minor: 9_360, expires_broker: '2026-12-26T15:00:00', order_ticket: 'ORDER:385816903', position_ticket: null,
    cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null,
    expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: '2026-12-26T13:00:00.000Z', replaces: null, part: 1, part_of: null,
    last_ack_n: 1, created_at: at, updated_at: at,
  }
  const half2: ExecutorOrder = { ...half1, id: 'aasecon2', risk_minor: 8_320, order_ticket: 'ORDER:385816904', part: 2, part_of: half1.id }
  insertExecutorOrder(temp.db, half1)
  insertExecutorOrder(temp.db, half2)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { plan, other, half1, half2, backUp, restore }
}

describe('0096 across a restore', () => {
  it('comes back exactly — the plan’s halves, and the pair from a file that lists the second half first', () => {
    const { plan, half1, half2, backUp, restore } = journal()
    expect(exportJournal(temp.db, NOW).executor_orders?.map((order) => order.id)).toEqual([half2.id, half1.id])
    restore(backUp().name)
    expect(listAllExecutorOrders(temp.db)).toEqual([half2, half1])
    expect(getCard(temp.db, plan.id)).toEqual(plan)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0096 as one-target plans and orders of no half', () => {
    const { plan, half1, half2, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: Record<string, unknown>[]; executor_orders: Record<string, unknown>[] }
    const without = (rows: Record<string, unknown>[], columns: readonly string[]) => rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => !columns.includes(key))))
    fs.writeFileSync(file, JSON.stringify({ ...parsed, cards: without(parsed.cards, ['target2_price_scaled', 'part1_lots_hundredths']), executor_orders: without(parsed.executor_orders, ['part', 'part_of']) }))
    restore(stored.name)
    expect(getCard(temp.db, plan.id)).toEqual({ ...plan, target2_price_scaled: null, part1_lots_hundredths: null })
    expect(listAllExecutorOrders(temp.db)).toEqual([{ ...half2, part: null, part_of: null }, { ...half1, part: null }])
  })

  it('refuses a second half whose first is missing, no first half, or another plan’s — and a first half with two', () => {
    const { other, half1, half2 } = journal()
    const backup = exportJournal(temp.db, NOW)
    const taken = (executor_orders: readonly ExecutorOrder[]): boolean => BackupSchema.safeParse({ ...backup, executor_orders }).success
    expect(taken([half1, half2])).toBe(true)
    expect(taken([half2, half1])).toBe(true)
    expect(taken([half1]), 'a first half whose second was never written').toBe(true)
    expect(taken([half2])).toBe(false)
    expect(taken([{ ...half1, part: null }, half2])).toBe(false)
    expect(taken([half1, { ...half2, plan_card_id: other.id }])).toBe(false)
    expect(taken([half1, half2, { ...half2, id: 'bbsecon2' }])).toBe(false)
  })
})
