import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { drawsNothing } from '../../shared/plan-lines/input.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { listAllChartLines, setChartLines } from '../repository/plan-chart.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0081 across a backup and a restore** (UX-11 item 3, D-1068): which of a plan's lines the chart draws comes back with
 * its plan — a plan in the bin with its row too, so it is restored whole — and a file from before 0081, which has none,
 * restores every plan drawing all its lines, nothing back-filled. The pre-flight refuses, before anything is touched, a
 * plan's lines listed twice, lines of a card that is no plan or not in the file, and a row at every default (the journal
 * never keeps one). Red-proofed against this file alone: the put-back taken out of the restore — the first case red; the
 * pre-flight's all-default refusal taken out — the last case red.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-22T22:00:00+03:30')
const AT = '2026-11-22T08:00:00.000Z'

function journal() {
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_440 }))
  // Prices on all three lines: a plan with none has nothing to draw, and its switches would take it off the chart.
  const priced = { kind: 'PLAN', day: '2026-11-22', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 410_705, stop_price_scaled: 410_000, target_price_scaled: 412_110 } as const
  // Fixed ids, the higher-sorting one written first, so the export's ORDER BY is what puts them in order — every run
  // (the reviewer's note 4: random ids caught a dropped ORDER BY about half the time).
  const plan = createCard(temp.db, makeCard(account.id, { ...priced, id: '00000000-0000-4000-8000-0000000000bb' }), BY_OWNER)
  const binned = createCard(temp.db, makeCard(account.id, { ...priced, id: '00000000-0000-4000-8000-0000000000aa' }), BY_OWNER)
  const note = createCard(temp.db, makeCard(account.id, { kind: 'NOTE', day: '2026-11-22', timeframe: null }), BY_OWNER)
  expect(setChartLines(temp.db, plan.id, { entry: true, stop: false, target: true }, drawsNothing, AT)).not.toBeNull()
  expect(setChartLines(temp.db, binned.id, { entry: false, stop: false, target: true }, drawsNothing, AT)).not.toBeNull()
  deleteCard(temp.db, binned.id, '2026-11-22T11:40:00+03:30') // to the bin: a mark (D-218); its row stays
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { plan, binned, note, backUp, restore }
}

describe('0081 across a restore', () => {
  it('comes back exactly: a plan’s entry and target only, and a plan in the bin with its target alone', () => {
    const { plan, binned, backUp, restore } = journal()
    const rows = listAllChartLines(temp.db)
    expect(rows.map((row) => [row.card_id, row.show_entry, row.show_stop, row.show_target])).toEqual([[binned.id, 0, 0, 1], [plan.id, 1, 0, 1]])
    const { name } = backUp()
    restore(name)
    expect(listAllChartLines(temp.db)).toEqual(rows)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('carries the two level lines (0089) both ways: C on beside two lines off, I on with every price line on', () => {
    const { plan, binned, backUp, restore } = journal()
    // Nothing writes them before the send dialog's checkbox (CHART-1's commit 11): put in as that send would leave them.
    temp.db.prepare('UPDATE plan_chart_lines SET show_cancel = 1 WHERE card_id = ?').run(binned.id)
    temp.db.prepare('UPDATE plan_chart_lines SET show_stop = 1, show_invalidation = 1 WHERE card_id = ?').run(plan.id)
    const rows = listAllChartLines(temp.db)
    expect(rows.map((row) => [row.card_id, row.show_entry, row.show_stop, row.show_target, row.show_cancel, row.show_invalidation])).toEqual([[binned.id, 0, 0, 1, 1, 0], [plan.id, 1, 1, 1, 0, 1]])
    const { name } = backUp()
    restore(name)
    expect(listAllChartLines(temp.db)).toEqual(rows)
  })

  it('reads both level lines off from a file from before 0089 — nothing back-filled', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { plan_chart_lines: Record<string, unknown>[] }
    for (const row of parsed.plan_chart_lines) {
      delete row.show_cancel
      delete row.show_invalidation
    }
    fs.writeFileSync(file, JSON.stringify(parsed))
    restore(stored.name)
    expect(listAllChartLines(temp.db).map((row) => [row.show_cancel, row.show_invalidation])).toEqual([[0, 0], [0, 0]])
  })

  it('restores a file from before 0081 with every plan drawing all its lines — nothing back-filled', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { plan_chart_lines?: unknown }
    delete parsed.plan_chart_lines
    fs.writeFileSync(file, JSON.stringify(parsed))
    restore(stored.name)
    expect(listAllChartLines(temp.db)).toEqual([])
  })

  it('refuses a plan’s lines twice, lines of no plan or of a card not in the file, and a row at every default', () => {
    const { note } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [row] = backup.plan_chart_lines ?? []
    if (row === undefined) throw new Error('the journal above holds two')
    expect(BackupSchema.safeParse(backup).success).toBe(true)
    expect(BackupSchema.safeParse({ ...backup, plan_chart_lines: [row, row] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, plan_chart_lines: [{ ...row, card_id: note.id }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, plan_chart_lines: [{ ...row, card_id: '00000000-0000-4000-8000-999999999999' }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, plan_chart_lines: [{ ...row, show_entry: 0, show_stop: 0, show_target: 0 }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, plan_chart_lines: [{ ...row, show_entry: 1, show_stop: 1, show_target: 1 }] }).success).toBe(false)
  })
})
