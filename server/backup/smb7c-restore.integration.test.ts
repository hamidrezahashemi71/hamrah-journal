import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { confirmPrepOnce, finishOnce, linkNoTradeOnce, listAllDayRoutines } from '../repository/day-routines.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0062 across a backup and a restore** (SMB7-C, S2): the day's routine rows — his «تأیید پرپ», the No-Trade note's
 * link, the finish with its strength and skips — come back exactly; a file from before 0062 restores with none; a
 * damaged file is refused before anything is touched; and **a pre-0062 file whose prep run still holds a press is
 * refused with its reason**, never stripped in silence (scope-warden: no copy of the migration's move).
 *
 * Red-proof, against this file alone: the routine line taken out of `putBackCardFacts` — "comes back exactly" failed.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-10T23:00:00+03:30')

function journal() {
  const accountId = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  const note = createCard(temp.db, makeCard(accountId, { body: 'No-Trade: وسط رنج / خلاف روز / بعد از E-Gap' }), 'as-recorded')
  confirmPrepOnce(temp.db, accountId, '2026-11-09', INSTANT)
  linkNoTradeOnce(temp.db, accountId, '2026-11-10', note.id)
  finishOnce(temp.db, accountId, '2026-11-10', INSTANT, ['SILENCE'], 'STRONG')
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name, 'WORK')
  return { accountId, note, backUp, restore }
}

const read = (directory: string): Record<string, unknown> => JSON.parse(fs.readFileSync(path.join(directory, 'journal.json'), 'utf8')) as Record<string, unknown>
const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  fs.writeFileSync(path.join(directory, 'journal.json'), JSON.stringify(change(read(directory))))
}

describe('0062 across a restore', () => {
  it('comes back exactly — the press, the note’s link, the finish with its strength and skips', () => {
    const { backUp, restore } = journal()
    const before = listAllDayRoutines(temp.db)
    expect(before.map((row) => [row.broker_day, row.prep_confirmed_at !== null, row.no_trade_card_id !== null, row.strength, row.skipped_steps])).toEqual([
      ['2026-11-09', true, false, null, null], ['2026-11-10', false, true, 'STRONG', ['SILENCE']],
    ])
    const { name } = backUp()
    restore(name)
    expect(listAllDayRoutines(temp.db)).toEqual(before)
  })

  it('restores a file from before 0062 with no routine rows', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => Object.fromEntries(Object.entries(file).filter(([key]) => key !== 'day_routines')))
    restore(stored.name)
    expect(listAllDayRoutines(temp.db)).toEqual([])
  })

  it('refuses, before touching anything, a day twice, an account the file does not hold, a note of another account', () => {
    const { backUp } = journal()
    const file = read(backUp().directory)
    expect(BackupSchema.safeParse(file).success).toBe(true)
    const rows = file.day_routines as Record<string, unknown>[]
    expect(BackupSchema.safeParse({ ...file, day_routines: [...rows, ...rows] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, day_routines: rows.map((row) => ({ ...row, account_id: crypto.randomUUID() })) }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, day_routines: rows.map((row) => ({ ...row, no_trade_card_id: row.no_trade_card_id === null ? null : crypto.randomUUID() })) }).success).toBe(false)
  })

  it('reads a pre-0062 run’s empty press as nothing, and refuses a file whose run holds one — with its reason', () => {
    const { accountId, note, backUp } = journal()
    const file = read(backUp().directory)
    const run = {
      id: crypto.randomUUID(), account_id: accountId, broker_day: '2026-11-09', symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 4257, move_atr_hundredths: 801,
      atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: '2026-11-09T09:30:00', imported_at: INSTANT, source: 'indicator', card_id: note.id,
    }
    expect(BackupSchema.safeParse({ ...file, prep_runs: [{ ...run, confirmed_at: null }] }).success).toBe(true)
    const pressed = BackupSchema.safeParse({ ...file, prep_runs: [{ ...run, confirmed_at: INSTANT }] })
    expect(pressed.success).toBe(false)
    expect(pressed.error?.issues.map((issue) => issue.message).join('\n')).toContain('«تأیید پرپ» written before migration 0062')
  })
})
