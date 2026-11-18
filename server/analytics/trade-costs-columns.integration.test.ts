import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { statsOf } from '../domain/stats/report.ts'
import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { tablesFromExport } from '../test-support/stats-journal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **What the broker charged, in the export and in «آمار»'s trade table** (UX-10B item 7, D-1018): `swap` and `commission`
 * are the trade's own plus its live closes', as far as recorded; empty when none was, never 0; and the table's row is the
 * export's cells, nothing worked out a second way.
 */
const DAY = '2026-11-12'
const at = (hhmm: string): string => `${DAY}T${hhmm}:00+03:30`
let temp: TempDb
let reader: Db | null = null
let root: string
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-ux10b-costs-'))
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari 25K' })).id
})
afterEach(() => {
  reader?.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function exported(): string {
  reader?.close()
  reader = openDb(temp.dbFile, { readonly: true })
  return exportAnalytics({ db: reader, exportRoot: root, accountId, from: null, to: null, today: DAY, tempName: `costs-${String(Date.now())}-${String(Math.random()).slice(2)}` }).folder
}

function rowOf(card: Card): Record<string, string> {
  const [header, ...lines] = fs.readFileSync(path.join(exported(), 'v_trades_enriched.csv'), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  const rows = lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
  const row = rows.find((one) => one.card_id === card.id)
  if (row === undefined) throw new Error('the trade is not in the export')
  return row
}

const trade = (hhmm: string, costs: Partial<Card>): Card => createCard(temp.db, makeTradeCard(accountId, { day: DAY, occurred_at: at(hhmm), ...costs }), BY_OWNER)
const close = (of: Card, hhmm: string, costs: Partial<Card>): Card =>
  createCard(temp.db, makeResultCard(accountId, { day: DAY, occurred_at: at(hhmm), settles_card_id: of.id, loss_minor: 600, ...costs }), BY_OWNER)

describe('the export’s swap and commission', () => {
  it('adds the trade’s own to each live close’s, and keeps them beside the net', () => {
    const opened = trade('10:00', { commission_minor: -70, swap_minor: -12 })
    close(opened, '10:05', { commission_minor: -35, swap_minor: -3 })
    close(opened, '10:06', { commission_minor: -35, swap_minor: 0 })
    const row = rowOf(opened)
    expect([row.swap, row.commission]).toEqual(['-0.15', '-1.40'])
    // net = the trade's own costs (−0.82) + each close's money (−6.00 twice): a close's costs are inside its money, and are not added again.
    expect(row.net).toBe('-12.82')
  })

  it('is empty, never 0, when no card recorded one', () => {
    const opened = trade('10:00', {})
    close(opened, '10:05', {})
    const row = rowOf(opened)
    expect([row.swap, row.commission]).toEqual(['', ''])
  })

  it('a recorded 0 prints as 0.00', () => {
    const row = rowOf(trade('10:00', { commission_minor: 0, swap_minor: 0 }))
    expect([row.swap, row.commission]).toEqual(['0.00', '0.00'])
  })

  it('a synced trade settled by a typed result shows the entry’s costs alone', () => {
    const opened = trade('10:00', { commission_minor: -70, swap_minor: -12 })
    close(opened, '10:05', {})
    const row = rowOf(opened)
    expect([row.swap, row.commission]).toEqual(['-0.12', '-0.70'])
  })

  it('a typed trade with a synced result shows the exit’s costs alone', () => {
    const opened = trade('10:00', {})
    close(opened, '10:05', { commission_minor: -35, swap_minor: -3 })
    const row = rowOf(opened)
    expect([row.swap, row.commission]).toEqual(['-0.03', '-0.35'])
  })

  it('a close in the bin leaves the figure with its money', () => {
    const opened = trade('10:00', { commission_minor: -70, swap_minor: -12 })
    const binned = close(opened, '10:05', { commission_minor: -35, swap_minor: -3 })
    deleteCard(temp.db, binned.id, at('11:00'))
    const row = rowOf(opened)
    expect([row.swap, row.commission]).toEqual(['-0.12', '-0.70'])
  })
})

describe('«آمار»’s trade row is the export’s cells', () => {
  it('symbol, side, prices as spelled, costs and the close’s day', () => {
    const opened = trade('10:00', { commission_minor: -70, swap_minor: -12 })
    close(opened, '10:05', { commission_minor: -35, swap_minor: -3 })
    const report = statsOf(tablesFromExport(exported()), { account: { account_id: accountId, mode: 'WORK', currency: 'USD' }, from: DAY, to: DAY })
    const row = rowOf(opened)
    expect(report.trades).toHaveLength(1)
    expect(report.trades[0]).toMatchObject({
      symbol: row.symbol, direction: row.direction, entry: row.entry, stop: row.stop, target: row.target,
      swap_minor: -15, commission_minor: -105, closed_day: DAY,
    })
  })
})
