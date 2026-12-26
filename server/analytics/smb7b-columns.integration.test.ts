import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { recordContextAnswers } from '../repository/trade-context.ts'
import { INSTANT, makeAccount, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **SMB7-B's five columns, in the export** (D-935) — his context answers after the open, as written once: «نمی‌دانم» as
 * UNKNOWN and a skip as SKIPPED; **a trade never asked has five empty cells** — never NO, never back-filled. After
 * `panel_lots`, the last column before them (C6: added, never moved). Red-proof against this file: the LEFT JOIN made a
 * JOIN (the trade never asked dropped out of the view).
 */
const DAY = '2026-11-04'
const CONTEXT = ['context_fresh_move', 'context_volume', 'context_institutions', 'context_catalyst', 'context_strength']
let temp: TempDb
let reader: Db | null = null
let root: string
beforeEach(() => {
  temp = makeTempDb()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-smb7b-analytics-'))
})
afterEach(() => {
  reader?.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function tradeRows(accountId: string): Record<string, string>[] {
  reader?.close()
  reader = openDb(temp.dbFile, { readonly: true })
  const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId, from: null, to: null, today: DAY, tempName: 'smb7b' })
  const [header, ...lines] = fs.readFileSync(path.join(folder, 'v_trades_enriched.csv'), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}

describe('the export’s SMB7-B columns', () => {
  it('carries each trade’s five answers as written, five empty cells for one never asked, after `panel_lots`', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'SMB7-B' }))
    const owner = { by: 'owner' } as const
    const asked = createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: `${DAY}T10:00:00+03:30`, mt5_ticket: 'DEAL:6001' }), owner)
    const skipped = createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: `${DAY}T10:10:00+03:30`, mt5_ticket: 'DEAL:6002' }), owner)
    const never = createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: `${DAY}T10:20:00+03:30` }), owner)
    recordContextAnswers(temp.db, { card_id: asked.id, account_id: account.id, fresh_move: 'YES', volume: 'NO', institutions: 'UNKNOWN', catalyst: 'SKIPPED', strength: 'SKIPPED', answered_at: INSTANT })
    recordContextAnswers(temp.db, { card_id: skipped.id, account_id: account.id, fresh_move: 'SKIPPED', volume: 'SKIPPED', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED', answered_at: INSTANT })

    const rows = tradeRows(account.id)
    const of = (id: string) => CONTEXT.map((name) => rows.find((row) => row.card_id === id)?.[name])
    expect(of(asked.id)).toEqual(['YES', 'NO', 'UNKNOWN', 'SKIPPED', 'SKIPPED'])
    expect(of(skipped.id)).toEqual(['SKIPPED', 'SKIPPED', 'SKIPPED', 'SKIPPED', 'SKIPPED'])
    expect(of(never.id)).toEqual(['', '', '', '', ''])
    // GREEN-4's `order_type` follows them, then PLAY-1A's play, PLAYS-1C's R basis, then UX-10B's costs — as every column added since does (C6, D-983, D-991, D-1003, D-1018).
    expect(Object.keys(rows[0] ?? {}).slice(-21)).toEqual(['panel_lots', ...CONTEXT, 'order_type', 'setup_name', 'setup_version', 'risk_typed', 'r_basis', 'r_missing', 'r_typed', 'swap', 'commission', 'context_source_in_force', 'entry_trigger', 'mood_after', 'tags', 'setup_named_after_close', 'order_part'])
  })
})
