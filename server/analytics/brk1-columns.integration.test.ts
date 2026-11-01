import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { NO_FIGURES } from '../../shared/schemas/breakout.ts'
import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { fillBreakout } from '../repository/breakout-snapshots.ts'
import { createCardWithBreakout } from '../repository/card-breakout.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeAccount, makeCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **BRK-1's snapshot in the export** (D-867, the contract ANALYTICS-1 wrote ahead of it): a filled row as decimal strings
 * at its own scale — R from hundredths, instants in UTC — a pending one with its moment and nothing else, and a card in
 * the bin no row at all. An empty cell is unknown, never zero.
 */
const DAY = '2026-11-01'
const SAVE = '2026-11-01T12:00:00+03:30'
const owner = { by: 'owner' } as const
let temp: TempDb
let reader: Db | null
let root: string
beforeEach(() => {
  temp = makeTempDb()
  reader = null
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-brk1-analytics-'))
})
afterEach(() => {
  reader?.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function rowsOf(folder: string, view: string): Record<string, string>[] {
  const [header, ...lines] = fs.readFileSync(path.join(folder, `${view}.csv`), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}

describe('v_breakouts', () => {
  it('carries a filled snapshot as decimal strings, a pending one with only its moment, and nothing of a card in the bin', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    const plan = createCardWithBreakout(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION, created_at: SAVE, updated_at: SAVE }), owner)
    const trade = createCardWithBreakout(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: SAVE }), owner)
    const binned = createCardWithBreakout(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION }), owner)
    fillBreakout(temp.db, plan.id, {
      ...NO_FIGURES, brk_level_scaled: 439_412, brk_level_source: 'PLAN_ENTRY', brk_touch_count: 3, brk_compression_bp: 6200, brk_overlap_bp: 4000, brk_approach: 'CHANNEL',
      brk_bar_body_bp: -2500, brk_bar_size_bp: 9000, brk_room_r_hundredths: 240, brk_session: 'LONDON', brk_news_minutes: -45, brk_atr_scaled: 150,
    }, 100, SAVE)
    deleteCard(temp.db, binned.id, SAVE)
    reader = openDb(temp.dbFile, { readonly: true })

    const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId: account.id, from: null, to: null, today: DAY, tempName: 'brk1' })
    const rows = rowsOf(folder, 'v_breakouts')
    expect(rows.map((row) => row.card_id).sort()).toEqual([plan.id, trade.id].sort())
    expect(rows.find((row) => row.card_id === plan.id)).toMatchObject({
      kind: 'PLAN', mode: 'WORK', brk_level: '4394.12', brk_level_source: 'PLAN_ENTRY', brk_touch_count: '3', brk_compression_bp: '6200', brk_overlap_bp: '4000',
      brk_approach: 'CHANNEL', brk_bar_body_bp: '-2500', brk_bar_size_bp: '9000', brk_room_r: '2.40', brk_session: 'LONDON', brk_news_minutes: '-45', brk_atr: '1.50',
      brk_computed_at: '2026-11-01T08:30:00Z', brk_outcome: '', brk_mfe_r: '', as_of: '2026-11-01T08:30:00Z',
    })
    expect(rows.find((row) => row.card_id === trade.id)).toMatchObject({ brk_level: '', brk_touch_count: '', brk_computed_at: '', as_of: '2026-11-01T08:30:00Z' })
  })
})
