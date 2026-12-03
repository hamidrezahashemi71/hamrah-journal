import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { ChartLevelRow } from '../../shared/schemas/chart-level.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { listAllChartLevels, putBackChartLevel } from '../repository/chart-levels.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0089's levels across a backup and a restore** (CHART-1, D-1127): his levels come back exactly — a zone, a kept one,
 * one he removed (soft: the record of what he drew, and what the undo brings back), one on another symbol and one on
 * another account — ordered by id; a file from before 0089 restores with none. The pre-flight refuses, before anything is
 * touched, a level twice, a level of an account not in the file, on a symbol its account does not define there, or
 * naming a card that is not one of its account's. Nothing writes a level yet (session 2's routes): the rows are put in
 * by the restore's own put-back.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-12-03T10:00:00+03:30')
const AT = '2026-12-03T06:30:00.000Z'

function journal() {
  const alpari = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 }))
  const fene = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_440 }))
  const analysis = createCard(temp.db, makeCard(alpari.id, { kind: 'ANALYSIS', day: '2026-12-03' }), BY_OWNER)
  const level = (id: string, extra: Partial<ChartLevelRow> = {}): ChartLevelRow => ({
    id, account_id: alpari.id, symbol: 'XAUUSD', day: '2026-12-03', price_scaled: 364_050, upper_scaled: null, price_scale: 100,
    label: 'سقف پایین\u200cتر صبح؛ مرز کانال', kind: null, kept: 0, source_card_id: null, position: 0, created_at: AT, updated_at: AT, removed_at: null, ...extra,
  })
  // Fixed ids, written high to low, so the export's ORDER BY is what puts them in order — every run.
  const rows = [
    level('00000000-0000-4000-8000-0000000000ff', { symbol: 'US30', price_scaled: 445_125, price_scale: 10, label: 'RN', position: 0 }),
    level('00000000-0000-4000-8000-0000000000ee', { account_id: fene.id, price_scale: 1000, price_scaled: 3_640_505, label: 'FeneFX' }),
    level('00000000-0000-4000-8000-0000000000dd', { removed_at: '2026-12-03T06:31:00.000Z', updated_at: '2026-12-03T06:31:00.000Z', position: 3 }),
    level('00000000-0000-4000-8000-0000000000cc', { kept: 1, kind: 'SUPPORT', day: '2026-12-02', label: 'کف دیروز', position: 2, source_card_id: analysis.id }),
    level('00000000-0000-4000-8000-0000000000bb', { price_scaled: 362_500, upper_scaled: 362_890, kind: 'ZONE', label: 'ناحیه\u0654 فروش', position: 1 }),
  ]
  for (const row of rows) putBackChartLevel(temp.db, row)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { alpari, fene, analysis, rows, backUp, restore }
}

describe('0089 across a restore', () => {
  it('comes back exactly \u2014 a zone, a kept one, a removed one, another symbol, another account \u2014 ordered by id', () => {
    const { rows, backUp, restore } = journal()
    const listed = listAllChartLevels(temp.db)
    expect(listed.map((row) => row.id)).toEqual(rows.map((row) => row.id).reverse())
    const { name } = backUp()
    restore(name)
    expect(listAllChartLevels(temp.db)).toEqual(listed)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0089 with no level \u2014 nothing back-filled', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { chart_levels?: unknown }
    delete parsed.chart_levels
    fs.writeFileSync(file, JSON.stringify(parsed))
    restore(stored.name)
    expect(listAllChartLevels(temp.db)).toEqual([])
  })

  it('refuses a level twice, of an account not in the file, on a symbol its account does not define, or naming another account’s card', () => {
    const { fene, analysis } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [row] = backup.chart_levels ?? []
    if (row === undefined) throw new Error('the journal above holds five')
    const others = (backup.chart_levels ?? []).slice(1)
    const fenesCard = createCard(temp.db, makeCard(fene.id, { kind: 'ANALYSIS', day: '2026-12-03' }), BY_OWNER)
    const withFenesCard = exportJournal(temp.db, NOW)
    expect(BackupSchema.safeParse(backup).success).toBe(true)
    expect(BackupSchema.safeParse({ ...backup, chart_levels: [row, row, ...others] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, chart_levels: [{ ...row, account_id: '00000000-0000-4000-8000-999999999999' }, ...others] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, chart_levels: [{ ...row, symbol: 'EURUSD' }, ...others] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...withFenesCard, chart_levels: [{ ...row, account_id: analysis.account_id, source_card_id: fenesCard.id }, ...others] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...withFenesCard, chart_levels: [{ ...row, source_card_id: analysis.id }, ...others] }).success).toBe(true)
  })

  it('refuses a row the table would refuse \u2014 judged by its schema, instants by Date.parse, never as text', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [row] = backup.chart_levels ?? []
    if (row === undefined) throw new Error('the journal above holds five')
    const others = (backup.chart_levels ?? []).slice(1)
    const refused = (patch: Partial<ChartLevelRow>): boolean => !BackupSchema.safeParse({ ...backup, chart_levels: [{ ...row, ...patch }, ...others] }).success
    expect(refused({ price_scale: 2 })).toBe(true)
    expect(refused({ upper_scaled: row.price_scaled })).toBe(true)
    expect(refused({ label: 'a\tb' })).toBe(true)
    expect(refused({ label: ' a' })).toBe(true)
    expect(refused({ kind: 'LEVEL' as never })).toBe(true)
    expect(refused({ day: '2026-02-30' })).toBe(true)
    expect(refused({ created_at: '2026-12-03T06:30:00.001Z', updated_at: '2026-12-03T06:30:00Z' })).toBe(true) // 20 characters sort after 24 as text
    expect(refused({ created_at: '2026-12-03T06:30:00Z', updated_at: '2026-12-03T06:30:00.001Z' })).toBe(false)
  })
})
