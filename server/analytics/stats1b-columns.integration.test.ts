import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { PlanSources } from '../../shared/schemas/plan-sources.ts'
import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { getGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { makeAccount, makeCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **STATS-1B's columns, in the export** (D-905, D-906) — every cell by hand. A plan «ساخت #plan» built on 4394.12 with an
 * ATR of 1.50 and the panel's 0.02 lots; K = 0.50 × ATR (his default) is 0.75. A fill at 4394.52 is 0.40 away: 0.26 × ATR,
 * near; one at 4395.52 is 1.40 away: 0.93 × ATR, far — and near once K is 1.00, since the verdict is his rule as it
 * stands. A plan typed by hand, a plan of another symbol and no plan cannot be judged: empty, never 0. Red-proof against
 * this file: the symbol check dropped (the US30 fill judged on gold's scale).
 */
const DAY = '2026-11-02'
const SOURCES: PlanSources = {
  symbol: 'XAUUSD', direction: 'LONG', atr_scaled: 150, family: 'BLSH', level: { source: 'PREV_DAY_LOW', scaled: 439_412 }, structure_scaled: null,
  stop: null, target: null, lots_hundredths: 2, grade: { rule: 'B', reason: 'RANGE' }, proposal: null,
}
let temp: TempDb
let reader: Db | null = null
let root: string
beforeEach(() => {
  temp = makeTempDb()
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-stats1b-analytics-'))
})
afterEach(() => {
  reader?.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function rowsOf(accountId: string, view: string, name: string): Record<string, string>[] {
  reader?.close()
  reader = openDb(temp.dbFile, { readonly: true })
  const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId, from: null, to: null, today: DAY, tempName: name })
  const [header, ...lines] = fs.readFileSync(path.join(folder, `${view}.csv`), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}

const pick = (row: Record<string, string> | undefined, names: readonly string[]) => Object.fromEntries(names.map((name) => [name, row?.[name]]))
const ENTRY = ['entry_level_atr', 'entry_far', 'panel_lots']

describe('the export’s STATS-1B columns', () => {
  it('judges each fill against the level and ATR its plan was built on, by his K as it stands — and carries the panel’s lots', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'Stats 1B' }))
    const owner = { by: 'owner' } as const
    const built = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION, plan_sources: SOURCES }), owner)
    const typed = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION }), owner)
    const trade = (at: string, overrides: Parameters<typeof makeTradeCard>[1]) => createCard(temp.db, makeTradeCard(account.id, { day: DAY, occurred_at: `${DAY}T${at}:00+03:30`, ...overrides }), owner)
    const near = trade('10:00', { from_plan_card_id: built.id, entry_price_scaled: 439_452 })
    const far = trade('10:10', { from_plan_card_id: built.id, entry_price_scaled: 439_552 })
    const other = trade('10:20', { from_plan_card_id: built.id, symbol: 'US30', entry_price_scaled: 4_745_000 })
    const handTyped = trade('10:30', { from_plan_card_id: typed.id })
    const alone = trade('10:40', {})

    const of = (rows: Record<string, string>[], id: string) => pick(rows.find((row) => row.card_id === id), ENTRY)
    const first = rowsOf(account.id, 'v_trades_enriched', 'k50')
    expect(of(first, near.id)).toEqual({ entry_level_atr: '0.26', entry_far: 'N', panel_lots: '0.02' })
    expect(of(first, far.id)).toEqual({ entry_level_atr: '0.93', entry_far: 'Y', panel_lots: '0.02' })
    for (const id of [other.id, handTyped.id, alone.id]) expect(of(first, id)).toEqual({ entry_level_atr: '', entry_far: '', panel_lots: '' })
    // after `closed_day`, as every new column is (C6: no column moves) — SMB7-B's five follow them (`smb7b-columns`)
    const keys = Object.keys(first[0] ?? {})
    expect(keys.slice(keys.indexOf('closed_day'), keys.indexOf('closed_day') + 4)).toEqual(['closed_day', ...ENTRY])

    saveGuardSettings(temp.db, account.id, { ...getGuardSettings(temp.db, account.id), entry_far_atr_hundredths: 100 }, '2026-11-02T00:00:00Z')
    expect(of(rowsOf(account.id, 'v_trades_enriched', 'k100'), far.id)).toEqual({ entry_level_atr: '0.93', entry_far: 'N', panel_lots: '0.02' })
  })

  it('gives each day his end moods and R5’s gap as Settings stand — off is empty, never 0', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'Stats 1B days' }))
    createCard(temp.db, makeTradeCard(account.id, { day: DAY }), { by: 'owner' })
    const days = (name: string) => pick(rowsOf(account.id, 'v_days', name)[0], ['r31_mode', 'end_moods', 'reentry_gap_min'])
    expect(days('defaults')).toEqual({ r31_mode: 'static', end_moods: 'IMPATIENT GREEDY ANGRY', reentry_gap_min: '15' })
    saveGuardSettings(temp.db, account.id, { ...getGuardSettings(temp.db, account.id), end_moods: [], revenge_minutes: null }, '2026-11-02T00:00:00Z')
    expect(days('off')).toEqual({ r31_mode: 'static', end_moods: '', reentry_gap_min: '' })
    expect(Object.keys(rowsOf(account.id, 'v_days', 'order')[0] ?? {}).slice(-3)).toEqual(['r31_mode', 'end_moods', 'reentry_gap_min'])
  })
})
