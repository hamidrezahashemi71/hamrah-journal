import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { exportAnalytics } from '../analytics/export.ts'
import { openDb } from '../db/connection.ts'
import { tradesCsv } from '../domain/day-export/csv.ts'
import { dayMarkdown } from '../domain/day-export/markdown.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { readDayExport } from './day-export.ts'

/**
 * **A two-target plan in the files that leave the journal** (PLAN-PARTS-2, D-1243): `day.md`, `trades.csv` and the analytics
 * views, over one database — the plan's two columns and which half each trade's order was. A one-target plan beside it, sent and
 * filled too, says none of it.
 *
 * Red-proofs, this file alone: half 2 set against the first target; a half not read given target 1; the second half's lots read as
 * the total; the CSV's half dropped; a part read across accounts; the view's second target read from the first.
 */
const DAY = '2026-10-12'
const LOGIN = 96_440
const NEW_NUMBERS = { entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000, volume_lots_hundredths: 17 } as const
const TWO = { ...NEW_NUMBERS, target2_price_scaled: 418_000, part1_lots_hundredths: 9 } as const

let temp: TempDb
let root: string
let serial = 0
beforeEach(() => {
  temp = makeTempDb()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-parts-export-'))
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function filled(accountId: string, plan: Card, position: number, part: 1 | 2 | null, part_of: string | null = null, at = '08:00'): ExecutorOrder {
  serial += 1
  const order: ExecutorOrder = {
    id: `order${String(serial).padStart(3, '0')}`, account_id: accountId, plan_card_id: plan.id, login: LOGIN, status: 'FILLED', refusal: null, retcode: null, risk_minor: 2_000,
    expires_broker: `${DAY}T12:50:00`, order_ticket: `ORDER:${String(70 + position)}`, position_ticket: `POSITION:${String(position)}`, cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null,
    part, part_of, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null, cancel_when: null, expiry_kind: 'SPECIFIED', ended_broker: `${DAY}T11:55:00`, ended_cause: null,
    expires_at: null, replaces: null, last_ack_n: 2, created_at: `${DAY}T${at}:00.000Z`, updated_at: `${DAY}T08:10:00.000Z`,
  }
  insertExecutorOrder(temp.db, order)
  return order
}

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'Parts', mt5_account_number: LOGIN }))
  const plan = (time: string, prices: Partial<Card>) => createCard(temp.db, makeCard(account.id, { kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', day: DAY, occurred_at: `${DAY}T${time}:00+03:30`, ...prices }), BY_OWNER)
  const trade = (time: string, of: Card, position: number, target_price_scaled: number, lots: number) =>
    createCard(temp.db, makeTradeCard(account.id, { ...NEW_NUMBERS, day: DAY, occurred_at: `${DAY}T${time}:00+03:30`, from_plan_card_id: of.id, mt5_position_ticket: `POSITION:${String(position)}`, target_price_scaled, volume_lots_hundredths: lots }), BY_OWNER)
  const two = plan('10:00', TWO)
  const first = filled(account.id, two, 1, 1)
  filled(account.id, two, 2, 2, first.id)
  const one = plan('10:01', NEW_NUMBERS)
  filled(account.id, one, 3, null)
  // A position asked twice, the newer row the one that counts — and another account's order of the same position number, its own.
  filled(account.id, two, 2, 1, null, '07:00')
  const other = createAccount(temp.db, makeAccount({ name: 'Other' }))
  filled(other.id, createCard(temp.db, makeCard(other.id, { kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', day: DAY, ...TWO }), BY_OWNER), 3, 1)
  return { account, two, one, half1: trade('10:05', two, 1, 416_000, 9), half2: trade('10:06', two, 2, 418_000, 8), whole: trade('10:07', one, 3, 416_000, 17), unread: trade('10:08', two, 4, 418_000, 8) }
}

describe('a two-target plan in the exports', () => {
  it('day.md says both halves on the plan, which half each trade is, and sets each against its own target', () => {
    const { account } = journal()
    const read = readDayExport({ db: temp.db, today: () => DAY }, account, DAY)
    if (read === null) throw new Error('no day')
    const text = dayMarkdown(read.markdown)
    const lines = (word: string) => text.split('\n').filter((line) => line.includes(word)).map((line) => line.slice(line.indexOf(word)))

    expect(lines('Two targets:')).toEqual(['Two targets: first half 0.09 lots at target 4160.00, second half 0.08 lots at target 4180.00'])
    expect(lines('Its order:')).toEqual(['Its order: the first half of a two-target plan', 'Its order: the second half of a two-target plan'])
    expect(lines('Plan against execution:').map((line) => line.split('; ').at(-1))).toEqual([
      'target of the first half planned 4160.00 / executed 4160.00 (difference 0.00)',
      'target of the second half planned 4180.00 / executed 4180.00 (difference 0.00)',
      'target planned 4160.00 / executed 4160.00 (difference 0.00)',
      'target planned 4160.00 (first half) or 4180.00 (second half) / executed 4180.00 (not known to be a half)',
    ])

    const csv = tradesCsv(read.trades, 'USD', []).trimEnd().split('\r\n')
    expect(csv[0]?.split(',').slice(-3)).toEqual(['plan_target2', 'plan_part1_lots', 'order_part'])
    expect(csv.slice(1).map((line) => line.split(',').slice(-3))).toEqual([['4180.00', '0.09', '1'], ['4180.00', '0.09', '2'], ['', '', ''], ['4180.00', '0.09', '']])
  })

  it('reads the half from the order, not from the plan as it stands now: he may edit the second target after the fills', () => {
    const { account, two, one } = journal()
    updateCard(temp.db, two.id, { target2_price_scaled: null, part1_lots_hundredths: null }, `${DAY}T12:00:00+03:30`, BY_OWNER)
    updateCard(temp.db, one.id, { target2_price_scaled: 418_000, part1_lots_hundredths: 9 }, `${DAY}T12:00:00+03:30`, BY_OWNER)
    const read = readDayExport({ db: temp.db, today: () => DAY }, account, DAY)
    const targets = (read === null ? '' : dayMarkdown(read.markdown)).split('\n').filter((line) => line.includes('Plan against execution:')).map((line) => line.split('; ').at(-1))
    expect(targets.slice(0, 3)).toEqual([
      'target of the first half planned 4160.00 / executed 4160.00 (difference 0.00)',
      'target of the second half planned — / executed 4180.00',
      'target planned 4160.00 (first half) or 4180.00 (second half) / executed 4160.00 (not known to be a half)',
    ])
  })

  it('the analytics views gain the plan’s two columns and the order’s half — target and lots stay the first target and the total', () => {
    const { account, two, one, half1, half2, whole, unread } = journal()
    const reader = openDb(temp.dbFile, { readonly: true })
    const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId: account.id, from: null, to: null, today: DAY, tempName: 'parts' })
    reader.close()
    const cells = (view: string, names: readonly string[]): Record<string, string[]> => {
      const [header = [], ...rows] = fs.readFileSync(path.join(folder, `${view}.csv`), 'utf8').replace(/^\uFEFF/, '').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
      return Object.fromEntries(rows.map((row) => [row[header.indexOf('card_id')] ?? '<missing>', names.map((name) => row[header.indexOf(name)] ?? '<missing>')]))
    }
    expect(cells('v_plans_enriched', ['target', 'lots', 'target2', 'part1_lots'])).toEqual({ [two.id]: ['4160.00', '0.17', '4180.00', '0.09'], [one.id]: ['4160.00', '0.17', '', ''] })
    expect(cells('v_trades_enriched', ['order_part'])).toEqual({ [half1.id]: ['1'], [half2.id]: ['2'], [whole.id]: [''], [unread.id]: [''] })
  })
})
