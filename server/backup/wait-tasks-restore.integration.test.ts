import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllReminders } from '../repository/reminders.ts'
import { addWaitTask, deleteWaitTask, listAllWaitTasks, startWaitTask } from '../repository/wait-tasks.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0047 across a backup and a restore** (WAIT-1, D-785, D-787): his waiting list is the journal's, not an account's, so
 * the accounts' delete never takes it — a file that holds the key replaces it whole, a task's reminder with it; a file
 * from before 0047 leaves his list and its reminders standing (as his session notes, D-637). A reminder of a pre-0047
 * file carries no `wait_task_id`, and is read as a note's.
 */
let temp: TempDb
let ids: number
beforeEach(() => { temp = makeTempDb(); ids = 0 })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-28T10:00:00+03:30')
const AT = '2026-10-28T09:00:00+03:30'
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

function journal() {
  createAccount(temp.db, makeAccount())
  addWaitTask(temp.db, { title: 'چای', note: '', kind: 'LIFE', minutes: 5 }, AT, newId)
  const [top] = listAllWaitTasks(temp.db)
  if (top === undefined) throw new Error('the seeds are there')
  startWaitTask(temp.db, top.id, true, NOW, newId)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { tasks: listAllWaitTasks(temp.db), reminders: listAllReminders(temp.db), backUp, restore }
}

describe('0047 across a restore', () => {
  it('is carried by a backup, a task’s reminder with it', () => {
    const { tasks, reminders } = journal()
    expect(tasks).toHaveLength(9)
    const backup = exportJournal(temp.db, NOW)
    expect(backup.wait_tasks).toEqual(tasks)
    expect(backup.reminders).toEqual(reminders)
    expect(reminders).toMatchObject([{ card_id: null, wait_task_id: tasks[0]?.id }])
  })

  it('comes back exactly: a task added, deleted or started after the backup is as the backup had it', () => {
    const { tasks, reminders, backUp, restore } = journal()
    const { name } = backUp()
    addWaitTask(temp.db, { title: 'تازه', note: '', kind: 'NONE', minutes: 10 }, AT, newId)
    deleteWaitTask(temp.db, tasks[0]?.id ?? '')
    deleteWaitTask(temp.db, tasks[3]?.id ?? '')

    restore(name)

    expect(listAllWaitTasks(temp.db)).toEqual(tasks)
    expect(listAllReminders(temp.db)).toEqual(reminders)
  })

  it('leaves his list and its reminders standing when the file is from before 0047', () => {
    const { tasks, reminders, backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { wait_tasks, ...rest } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect((wait_tasks as unknown[]).length).toBe(9)
    // Before 0047 no reminder named a task, and none had the key at all.
    const before0047 = { ...rest, reminders: [] }
    expect(BackupSchema.safeParse(before0047).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0047))

    restore(stored.name)

    expect(listAllWaitTasks(temp.db)).toEqual(tasks)
    expect(listAllReminders(temp.db)).toEqual(reminders)
  })

  it('reads a reminder with no `wait_task_id` key — a pre-0047 file’s — as a note’s', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [reminder] = backup.reminders ?? []
    if (reminder === undefined) throw new Error('the journal above holds one')
    const old: Record<string, unknown> = { ...reminder, card_id: '00000000-0000-4000-8000-0000000000c1' }
    delete old.wait_task_id
    const parsed = BackupSchema.safeParse({ ...backup, reminders: [old] })
    // Refused for its missing note — not for the missing key, which reads as null.
    expect(parsed.success).toBe(false)
    expect(parsed.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['reminders.0.card_id'])
  })

  it('refuses a task twice, two under way, a reminder of a task not in the file, and a task of an account not in it', () => {
    const { tasks } = journal()
    const backup = exportJournal(temp.db, NOW)
    const [doing, second] = [tasks[0], tasks[1]]
    if (doing === undefined || second === undefined) throw new Error('the journal above holds nine')
    const refused = (changed: Record<string, unknown>) => BackupSchema.safeParse({ ...backup, ...changed }).success
    expect(refused({ wait_tasks: [...tasks, second] })).toBe(false)
    expect(refused({ wait_tasks: tasks.map((task) => (task.id === second.id ? { ...second, status: 'DOING', started_at: AT } : task)) })).toBe(false)
    expect(refused({ wait_tasks: tasks.filter((task) => task.id !== doing.id) })).toBe(false)
    expect(refused({ wait_tasks: [{ ...second, account_id: '00000000-0000-4000-8000-0000000000c2' }] })).toBe(false)
    expect(refused({})).toBe(true)
  })
})
