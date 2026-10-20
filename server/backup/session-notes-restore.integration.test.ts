import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { listSessionNotes, saveSessionNote } from '../repository/session-notes.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0039 across a backup and a restore** (FIELD-3, D-637): his session notes are the journal's, not an account's, so the
 * accounts' delete never takes them — a file that holds the key replaces them whole; a file from before 0039 leaves his
 * own standing (as `telegram_prefs`, D-584).
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-27T10:00:00+03:30')
const AT = '2026-10-19T09:00:00+03:30'

function journal() {
  saveSessionNote(temp.db, 'london', 'فقط بعد از شکست سقف آسیا', AT)
  const notes = saveSessionNote(temp.db, 'new_york', 'خبر ساعت 16:00 — صبر', AT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { notes, backUp, restore }
}

describe('0039 across a restore', () => {
  it('is carried by a backup', () => {
    const { notes } = journal()
    expect(notes).toHaveLength(2)
    expect(exportJournal(temp.db, NOW).session_notes).toEqual(notes)
  })

  it('comes back exactly: a note changed, added or removed after the backup is as the backup had it', () => {
    const { notes, backUp, restore } = journal()
    const { name } = backUp()
    saveSessionNote(temp.db, 'london', 'عوض شد', AT)
    saveSessionNote(temp.db, 'new_york', '', AT)
    saveSessionNote(temp.db, 'tokyo', 'تازه', AT)

    restore(name)

    expect(listSessionNotes(temp.db)).toEqual(notes)
  })

  it('leaves his notes standing when the file is from before 0039', () => {
    const { notes, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { session_notes, ...before0039 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect((session_notes as unknown[]).length).toBe(2)
    expect(BackupSchema.safeParse(before0039).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0039))

    restore(stored.name)

    expect(listSessionNotes(temp.db)).toEqual(notes)
  })

  it('refuses a file with one session twice, a session not of the five, or a note of two lines', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [first] = backup.session_notes ?? []
    if (first === undefined) throw new Error('the journal above holds two notes')
    expect(BackupSchema.safeParse({ ...backup, session_notes: [...(backup.session_notes ?? []), first] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, session_notes: [{ ...first, session: 'frankfurt' }] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...backup, session_notes: [{ ...first, note: 'one\ntwo' }] }).success).toBe(false)
  })
})
