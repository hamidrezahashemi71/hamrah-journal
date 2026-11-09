import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { addPrepRun, confirmPrepRun, listAllPrepLevels, listAllPrepRuns } from '../repository/prep.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0061 across a backup and a restore** (PREP-1, D-938): a run with its card's link and his «تأیید پرپ», and its
 * levels, come back exactly — the press exists nowhere else; a file from before 0061 restores with neither list; a
 * damaged file is refused before anything is touched.
 *
 * Red-proof, against this file alone: the two prep lines taken out of `putBackCardFacts` — "comes back exactly" failed.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-09T23:00:00+03:30')

function journal() {
  const accountId = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  const card = createCard(temp.db, makeCard(accountId, { body: 'پرپ خودکار 09:30 — XAUUSD · 2026-11-09' }), 'as-recorded')
  const runId = crypto.randomUUID()
  addPrepRun(temp.db, {
    id: runId, account_id: accountId, broker_day: '2026-11-09', symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 4257, move_atr_hundredths: 801,
    atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: '2026-11-09T09:30:00', imported_at: INSTANT, source: 'indicator', card_id: card.id, confirmed_at: null,
  }, [
    { run_id: runId, kind: 'PDH', price_scaled: 410_705, touches_48h: 2 },
    { run_id: runId, kind: 'RN-BELOW', price_scaled: 405_000, touches_48h: null },
  ])
  confirmPrepRun(temp.db, runId, INSTANT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name, 'WORK')
  return { backUp, restore }
}

const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  const file = path.join(directory, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}

describe('0061 across a restore', () => {
  it('comes back exactly — the card’s link and his press with it', () => {
    const { backUp, restore } = journal()
    const before = { runs: listAllPrepRuns(temp.db), levels: listAllPrepLevels(temp.db) }
    expect([before.runs.length, before.levels.length, before.runs[0]?.confirmed_at]).toEqual([1, 2, INSTANT])
    const { name } = backUp()
    restore(name)
    expect({ runs: listAllPrepRuns(temp.db), levels: listAllPrepLevels(temp.db) }).toEqual(before)
  })

  it('restores a file from before 0061 with neither list', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => Object.fromEntries(Object.entries(file).filter(([key]) => key !== 'prep_runs' && key !== 'prep_levels')))
    restore(stored.name)
    expect([listAllPrepRuns(temp.db), listAllPrepLevels(temp.db)]).toEqual([[], []])
  })

  it('refuses, before touching anything, a run of an account or card the file does not hold, a day twice, a level of no run', () => {
    const { backUp } = journal()
    const stored = backUp()
    const file = JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8')) as Record<string, unknown>
    expect(BackupSchema.safeParse(file).success).toBe(true)
    const runs = file.prep_runs as Record<string, unknown>[]
    const levels = file.prep_levels as Record<string, unknown>[]
    expect(BackupSchema.safeParse({ ...file, prep_runs: runs.map((run) => ({ ...run, card_id: crypto.randomUUID() })) }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, prep_runs: runs.map((run) => ({ ...run, account_id: crypto.randomUUID() })) }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, prep_runs: [...runs, ...runs.map((run) => ({ ...run, id: crypto.randomUUID(), card_id: null }))] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, prep_levels: levels.map((level) => ({ ...level, run_id: crypto.randomUUID() })) }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, prep_levels: [...levels, ...levels] }).success).toBe(false)
  })
})
