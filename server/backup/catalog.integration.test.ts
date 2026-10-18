import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createApp } from '../http/app.ts'
import { createAccount, listAccounts } from '../repository/accounts.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { listBackupSummaries } from './catalog.ts'
import { takeBackup } from './export.ts'
import { BackupRefused } from './refusal.ts'
import { restoreBackup, snapshotRoot } from './restore.ts'
import { listBackups } from './store.ts'

/**
 * **Choosing which backup to restore** (14d, D-214): the listing that describes each one, and a
 * restore that puts back the one named — not the newest.
 */

let temp: TempDb

const MONDAY = new Date('2026-09-14T08:00:00Z')
const TUESDAY = new Date('2026-09-15T08:00:00Z')
const WEDNESDAY = new Date('2026-09-16T08:00:00Z')
const LATER = new Date('2026-09-16T10:00:00Z')

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

/** Three backups: one card on Monday, two on Tuesday, three on Wednesday (the "mistake" is in the newest). */
function threeDays(): { accountId: string; names: string[] } {
  const account = createAccount(temp.db, makeAccount())
  const names: string[] = []
  for (const [index, at] of [MONDAY, TUESDAY, WEDNESDAY].entries()) {
    createCard(temp.db, makeCard(account.id, { body: `card ${String(index + 1)}` }), { by: 'owner' })
    names.push(takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, at, index === 0 ? 'manual' : 'daily').backup.name)
  }
  return { accountId: account.id, names }
}

describe('the listing', () => {
  it('describes every backup by what it holds, newest first', () => {
    const { names } = threeDays()

    expect(listBackupSummaries(temp.backupsRoot)).toEqual([
      { name: names[2], created_at: expect.stringMatching(/^2026-09-16T/) as unknown, trigger: 'daily', accounts: 1, cards: 3, images: 0 },
      { name: names[1], created_at: expect.stringMatching(/^2026-09-1[45]T/) as unknown, trigger: 'daily', accounts: 1, cards: 2, images: 0 },
      { name: names[0], created_at: expect.any(String) as unknown, trigger: 'manual', accounts: 1, cards: 1, images: 0 },
    ])
  })

  it('reads a backup written before 14d, which has no trigger, as one taken by the button', () => {
    const { names } = threeDays()
    const file = path.join(temp.backupsRoot, names[0]!, 'journal.json')
    const written = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    delete written.trigger
    fs.writeFileSync(file, JSON.stringify(written))

    expect(listBackupSummaries(temp.backupsRoot)[2]).toMatchObject({ name: names[0], trigger: 'manual', cards: 1 })
  })

  it('lists a damaged backup as damaged, and still lists the others', () => {
    const { names } = threeDays()
    fs.writeFileSync(path.join(temp.backupsRoot, names[1]!, 'journal.json'), '{ truncated')

    const listed = listBackupSummaries(temp.backupsRoot)
    expect(listed).toHaveLength(3)
    expect(listed[1]).toEqual({ name: names[1], damaged: expect.stringContaining('not valid JSON') as unknown })
    expect(listed[0]).toMatchObject({ cards: 3 })
    expect(listed[2]).toMatchObject({ cards: 1 })
  })

  it('does not list pre-restore snapshots or unfinished writes', () => {
    threeDays()
    fs.mkdirSync(path.join(temp.backupsRoot, '.tmp-crashed'))
    takeBackup(temp.db, snapshotRoot(temp.backupsRoot), temp.mediaRoot, LATER, 'pre-restore')

    expect(listBackupSummaries(temp.backupsRoot)).toHaveLength(3)
  })
})

describe('restoring the one he chose', () => {
  it('puts back the backup named, not the newest', () => {
    const { names } = threeDays()

    const result = restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, LATER, names[1]!)

    expect(result.restored).toEqual({ accounts: 1, cards: 2, images: 0 })
    expect(result.replaced).toEqual({ accounts: 1, cards: 3, images: 0 })
    expect(listAllCards(temp.db).map((card) => card.body).sort()).toEqual(['card 1', 'card 2'])
    // The rotation is untouched: the newer, mistaken backup is still there to go back to.
    expect(listBackups(temp.backupsRoot).map((backup) => backup.name)).toEqual([...names].reverse())
  })

  it.each([
    ['a name that is not there', 'backup-20200101T000000Z'],
    ['a path out of the folder', '..\\hamrah.db'],
    ['a relative path', '../backups'],
    ['a pre-restore snapshot', '_pre-restore'],
    ['an unfinished write', '.tmp-crashed'],
    ['nothing', ''],
  ])('refuses %s, and changes nothing', (_, name) => {
    threeDays()
    fs.mkdirSync(path.join(temp.backupsRoot, '.tmp-crashed'))
    const before = listFilesRecursively(temp.dataRoot)

    expect(() => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, LATER, name)).toThrow(BackupRefused)

    expect(listAllCards(temp.db)).toHaveLength(3)
    expect(listFilesRecursively(temp.dataRoot)).toEqual(before)
  })
})

describe('the routes', () => {
  function app() {
    return createApp({
      db: temp.db,
      mediaRoot: temp.mediaRoot,
      dataRoot: temp.dataRoot,
      backupsRoot: temp.backupsRoot,
      now: () => LATER,
    })
  }

  it('lists the backups with how many are kept, and says when there is no daily trigger', async () => {
    const { names } = threeDays()

    const body = (await (await app().request('/api/backups/list')).json()) as Record<string, unknown>

    expect(body.kept).toBe(7)
    expect((body.backups as { name: string }[]).map((backup) => backup.name)).toEqual([...names].reverse())
    expect(body.daily).toEqual({ enabled: false, failure: null })
  })

  it('restores the named backup', async () => {
    const { names } = threeDays()

    const response = await app().request(`/api/backups/restore?name=${names[0]!}`, { method: 'POST' })

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ restored: { cards: 1 }, replaced: { cards: 3 } })
    expect(listAccounts(temp.db)).toHaveLength(1)
  })

  it.each([
    ['a well-formed name that is not there', 'backup-20200101T000000Z'],
    ['a traversal', encodeURIComponent('..\\..\\hamrah.db')],
    ['a snapshot folder', '_pre-restore'],
  ])('answers %s with a 400, and changes nothing', async (_, name) => {
    threeDays()

    const response = await app().request(`/api/backups/restore?name=${name}`, { method: 'POST' })

    expect(response.status).toBe(400)
    expect(listAllCards(temp.db)).toHaveLength(3)
    expect(fs.existsSync(snapshotRoot(temp.backupsRoot))).toBe(false)
  })
})
