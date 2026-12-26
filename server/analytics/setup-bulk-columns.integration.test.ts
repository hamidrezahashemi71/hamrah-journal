import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { createSetup } from '../repository/setups.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { TRADE_COLUMNS } from './columns/trades.ts'
import { exportAnalytics } from './export.ts'

/**
 * **SETUP-BULK-1's column, in the export** (D-1187): `setup_named_after_close`, the last one then (C6; PLAN-PARTS-2's `order_part` follows it) — Y for a play put on
 * after the close, N for one named before it and for an open trade, empty when the trade names no play. A later leg
 * spells its leg 1's play and takes its leg 1's answer, though it is filed another day and closed after the press.
 */
const DAY = '2026-11-26'
const at = (time: string): string => `${DAY}T${time}:00+03:30`
let temp: TempDb
let reader: Db | null = null
let root: string
let sort = 0
beforeEach(() => {
  temp = makeTempDb()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-setup-bulk-analytics-'))
})
afterEach(() => {
  reader?.close()
  reader = null
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function cellsOf(accountId: string): Record<string, string> {
  reader = openDb(temp.dbFile, { readonly: true })
  const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId, from: null, to: null, today: DAY, tempName: 'v_trades_enriched' })
  const [header, ...lines] = fs.readFileSync(path.join(folder, 'v_trades_enriched.csv'), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  const [id, mark] = ['card_id', 'setup_named_after_close'].map((column) => (header ?? []).indexOf(column))
  return Object.fromEntries(lines.map((cells) => [cells[id ?? -1] ?? '<missing>', cells[mark ?? -1] ?? '<missing>']))
}

describe('the export’s `setup_named_after_close`', () => {
  it('says Y, N or nothing for each trade, and is the last column but PLAN-PARTS-2’s', () => {
    expect(TRADE_COLUMNS.at(-2)?.name).toBe('setup_named_after_close')
    const account = createAccount(temp.db, makeAccount({ name: 'Setup bulk' }))
    createSetup(temp.db, 'play-1', { name: 'BREAK', version: '1.0', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [] }, at('07:00'))
    const trade = (time: string, over: Partial<Card> = {}): Card =>
      createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: at(time), created_at: at(time), updated_at: at(time), sort_index: ++sort, ...over }), BY_OWNER)
    const close = (of: Card, time: string): void => {
      createCard(temp.db, makeResultCard(account.id, { day: DAY, occurred_at: at(time), created_at: at(time), updated_at: at(time), settles_card_id: of.id, loss_minor: 942, sort_index: ++sort }), { by: 'sync' })
    }
    const before = trade('10:00', { setup_id: 'play-1' })
    const after = trade('10:01')
    const never = trade('10:02')
    const open = trade('10:03', { setup_id: 'play-1' })
    const leg1 = trade('10:04', { day: '2026-11-25', mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1 })
    const leg2 = trade('10:05', { mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 2 })
    for (const card of [before, after, never, leg1]) close(card, '10:40')
    close(leg2, '12:00')
    for (const card of [after, leg1]) updateCard(temp.db, card.id, { setup_id: 'play-1' }, at('11:00'), BY_OWNER)

    expect(cellsOf(account.id)).toEqual({ [before.id]: 'N', [after.id]: 'Y', [never.id]: '', [open.id]: 'N', [leg1.id]: 'Y', [leg2.id]: 'Y' })
  })
})
