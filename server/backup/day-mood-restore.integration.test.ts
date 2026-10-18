import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { DayMood } from '../../shared/schemas/day-mood.ts'
import { createAccount } from '../repository/accounts.ts'
import { addDayMood, listAllDayMoods, listDayMoods } from '../repository/day-moods.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0038 across a backup and a restore** (FIELD-1F, D-618): his moods cascade with the account, so a backup that left
 * them out would lose every one at the first restore — and the order of two moods of one instant is which of them was
 * the day's. A file from before 0038 holds none, and restores with none.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')
const DAY = '2026-10-18'

function journal() {
  const account = createAccount(temp.db, makeAccount())
  const mood = (value: DayMood['mood'], at: string, note: string | null = null): DayMood => addDayMood(temp.db, { id: testId('mood'), account_id: account.id, broker_day: DAY, at, mood: value, note })
  // Two moods of one instant: the later-written is the day's, and a restore must keep that.
  const moods = [mood('CALM', `${DAY}T04:35:00.000Z`, 'خواب خوب'), mood('IMPATIENT', `${DAY}T07:10:00.000Z`), mood('ANGRY', `${DAY}T07:10:00.000Z`, 'انتقام')]
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, moods, backUp, restore }
}

describe('0038 across a restore', () => {
  it('is carried by a backup, in the order the moods were written', () => {
    const { moods } = journal()
    expect(exportJournal(temp.db, NOW).day_moods).toEqual(moods)
  })

  it('comes back exactly: a mood set after the backup is gone, and the later of two same-instant moods is still the day’s', () => {
    const { account, moods, backUp, restore } = journal()
    const { name } = backUp()
    addDayMood(temp.db, { id: testId('mood'), account_id: account.id, broker_day: DAY, at: `${DAY}T09:00:00.000Z`, mood: 'TIRED', note: null })

    restore(name)

    expect(listAllDayMoods(temp.db)).toEqual(moods)
    expect(listDayMoods(temp.db, account.id, DAY).at(-1)?.mood).toBe('ANGRY')
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a backup from before 0038 with no moods', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { day_moods, ...before0038 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect((day_moods as unknown[]).length).toBe(3)
    expect(BackupSchema.safeParse(before0038).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0038))

    restore(stored.name)

    expect(listAllDayMoods(temp.db)).toEqual([])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses a file with one mood id twice, a mood of an account it does not hold, or a mood not of the eight', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = backup.day_moods ?? []
    if (first === undefined) throw new Error('the journal above holds three moods')
    expect(BackupSchema.safeParse({ ...backup, day_moods: [...(backup.day_moods ?? []), first] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, day_moods: [{ ...first, account_id: testId('ghost') }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, day_moods: [{ ...first, mood: 'HAPPY' }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, day_moods: [{ ...first, note: '' }] }).success).toBe(false)
  })
})
