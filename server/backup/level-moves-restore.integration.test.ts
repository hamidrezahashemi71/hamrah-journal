import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { LevelMove } from '../../shared/schemas/level-move.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllLevelMoves, recordLevelMoves } from '../repository/level-moves.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0034 across a backup and a restore** (STOP-HIST-1, D-571): the moves cascade with the account, so a backup that left
 * them out would lose every one at the first restore. A file from before 0034 holds none and restores as it was.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')

function journal() {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: 96_938 }))
  const move = (broker_time: string, level: LevelMove['level'], to_scaled: number | null): LevelMove => ({
    id: testId('move'), account_id: account.id, position_ticket: 'POSITION:14178684', broker_time, level, price_scale: 1000, to_scaled, source: 'RECORDER', recorded_at: INSTANT,
  })
  const moves = [move('2026-10-15T12:10:01', 'SL', 4_148_284), move('2026-10-15T12:38:40', 'TP', 4_159_859), move('2026-10-15T12:50:00', 'SL', null)]
  expect(recordLevelMoves(temp.db, moves)).toBe(3)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, moves, move, backUp, restore }
}

describe('0034 across a restore', () => {
  it('is carried by a backup, in the order the moves were written', () => {
    const { moves } = journal()
    expect(exportJournal(temp.db, NOW).position_level_moves).toEqual(moves)
  })

  it('comes back exactly: a move kept after the backup is gone', () => {
    const { moves, move, backUp, restore } = journal()
    const { name } = backUp()
    recordLevelMoves(temp.db, [move('2026-10-15T13:05:00', 'SL', 4_150_100)])
    restore(name)
    expect(listAllLevelMoves(temp.db)).toEqual(moves)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a backup from before 0034 with no moves', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { position_level_moves, ...before0034 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect((position_level_moves as unknown[]).length).toBe(3)
    expect(BackupSchema.safeParse(before0034).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0034))
    restore(stored.name)
    expect(listAllLevelMoves(temp.db)).toEqual([])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses a file with one id twice, one move twice under two ids, or a move of an account it does not hold', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = backup.position_level_moves ?? []
    if (first === undefined) throw new Error('the journal above holds three moves')
    const all = backup.position_level_moves ?? []
    expect(BackupSchema.safeParse({ ...backup, position_level_moves: [...all, first] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, position_level_moves: [...all, { ...first, id: testId('move') }] }).success).toBe(false)
    const removal = all.find((move) => move.to_scaled === null)
    if (removal === undefined) throw new Error('the journal above holds a removal')
    expect(BackupSchema.safeParse({ ...backup, position_level_moves: [...all, { ...removal, id: testId('move') }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, position_level_moves: [{ ...first, account_id: testId('ghost') }] }).success).toBe(false)
    expect(BackupSchema.safeParse(backup).success).toBe(true)
  })
})
