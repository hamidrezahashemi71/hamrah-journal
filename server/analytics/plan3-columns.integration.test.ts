import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { makeAccount, makeCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **PLAN-3's facts for STATS-1, in the export** (D-837, D-838; S6): each plan's grade, the seconds from the analysis it
 * was drawn from to the plan, and from the plan to its first send — derived from stamps written once, never stored
 * twice; and each trade's grade, copied from its plan. A plan never sent and one drawn from nothing are empty, not 0.
 */
const DAY = '2026-10-30'
let temp: TempDb
let reader: Db
let root: string
beforeEach(() => {
  temp = makeTempDb()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-plan3-analytics-'))
})
afterEach(() => {
  reader.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function rowsOf(folder: string, view: string): Record<string, string>[] {
  const [header, ...lines] = fs.readFileSync(path.join(folder, `${view}.csv`), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}

describe('the export’s PLAN-3 columns', () => {
  it('carries the grade and the cycle’s two times, and leaves them empty where there is nothing to measure', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 }))
    const owner = { by: 'owner' } as const
    const analysis = createCard(temp.db, makeCard(account.id, { kind: 'ANALYSIS', day: DAY, created_at: '2026-10-30T10:00:00+03:30' }), owner)
    const built = createCard(temp.db, makeCard(account.id, {
      kind: 'PLAN', day: DAY, ...POSITION, grade: 'B', analysis_card_id: analysis.id, created_at: '2026-10-30T10:10:00+03:30',
    }), owner)
    const typed = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION, created_at: '2026-10-30T11:00:00+03:30' }), owner)
    createCard(temp.db, makeTradeCard(account.id, { day: DAY, from_plan_card_id: built.id, grade: 'B' }), owner)
    const order: ExecutorOrder = {
      id: 'k3f9x2ab', account_id: account.id, plan_card_id: built.id, login: 53_238_766, status: 'FILLED', refusal: null, retcode: 10_009,
      risk_minor: 5_200, expires_broker: '2026-10-30T12:52:00', order_ticket: 'ORDER:1', position_ticket: 'POSITION:1',
      cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 2, created_at: '2026-10-30T06:45:00.000Z', updated_at: '2026-10-30T06:50:00.000Z',
    }
    insertExecutorOrder(temp.db, order)
    reader = openDb(temp.dbFile, { readonly: true })

    const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId: account.id, from: null, to: null, today: DAY, tempName: 'plan3' })
    const plans = rowsOf(folder, 'v_plans_enriched')
    const of = (id: string) => plans.find((row) => row.card_id === id)
    // 10:00 → 10:10 is 600 s; the plan at 10:10 (+03:30) is 06:40Z, its order at 06:45Z — 300 s.
    expect(of(built.id)).toMatchObject({ grade: 'B', analysis_to_plan_s: '600', plan_to_send_s: '300' })
    expect(of(typed.id)).toMatchObject({ grade: '', analysis_to_plan_s: '', plan_to_send_s: '' })
    expect(rowsOf(folder, 'v_trades_enriched').map((row) => row.grade)).toEqual(['B'])
  })
})
