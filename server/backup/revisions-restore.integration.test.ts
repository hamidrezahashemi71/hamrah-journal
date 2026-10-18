import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { initialChanges } from '../../shared/card-revisions/diff.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCardImage } from '../repository/card-images.ts'
import { appendRevision, listAllRevisions, revisionImage } from '../repository/card-revisions.ts'
import { createCard, listAllCards, updateCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { INSTANT, makeAccount, makeCard, makeImage, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0037 across a backup and a restore** (FIELD-1E, D-605): a backup carries every card's history, and a restore puts
 * it back as recorded — id, time and actor and all (owner's answer to Q4). A file from before 0037 restores with a
 * revision 0 by `restore` for each card, from the values and images it comes back with — missing history never refuses
 * a restore — and a file whose history is damaged is refused before anything is touched.
 */
const NOW = new Date(2026, 9, 18, 12, 0)
const LATER = '2026-09-10T08:15:00+03:30'
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

function journal() {
  const account = createAccount(temp.db, makeAccount())
  const note = createCard(temp.db, makeCard(account.id, { kind: 'NOTE', timeframe: null, body: 'London open' }), { by: 'owner' })
  updateCard(temp.db, note.id, { body: 'London open — swept Asia' }, LATER, { by: 'owner' })
  const binned = createCard(temp.db, makeCard(account.id, { body: 'Binned' }), { by: 'sync' })
  createCardImage(temp.db, makeImage(binned.id, { original_name: 'chart.png' }), { by: 'system' })
  deleteCard(temp.db, binned.id, INSTANT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { note, binned, backUp, restore }
}

/** The files a restore checks for: `makeImage`'s rows point at paths nothing wrote. */
function writeImageFiles(): void {
  for (const image of exportJournal(temp.db, NOW).card_images) {
    const target = path.join(temp.mediaRoot, image.file_path)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, 'png')
    if (image.thumb_path !== null) fs.writeFileSync(path.join(temp.mediaRoot, image.thumb_path), 'webp')
  }
}

describe('0037 across a restore', () => {
  it('is carried by a backup: every revision, a binned card’s too, with its actor', () => {
    const { binned } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(backup.card_revisions).toEqual(listAllRevisions(temp.db))
    expect(backup.card_revisions?.filter((revision) => revision.card_id === binned.id).map((revision) => revision.actor)).toEqual(['sync', 'system'])
  })

  it('comes back exactly as recorded — edits made after the backup are gone, and no revision is added', () => {
    const { note, backUp, restore } = journal()
    writeImageFiles()
    const revisions = listAllRevisions(temp.db)
    const { name } = backUp()
    updateCard(temp.db, note.id, { body: 'after the backup' }, LATER, { by: 'owner' })
    restore(name)
    expect(listAllRevisions(temp.db)).toEqual(revisions)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('gives each card of a file from before 0037 a revision 0 by restore, from what it comes back with', () => {
    const { backUp, restore } = journal()
    writeImageFiles()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { card_revisions, ...before0037 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect((card_revisions as unknown[]).length).toBe(4)
    expect(BackupSchema.safeParse(before0037).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0037))
    restore(stored.name)

    const cards = listAllCards(temp.db)
    const revisions = listAllRevisions(temp.db)
    expect(revisions).toHaveLength(cards.length)
    const images = exportJournal(temp.db, NOW).card_images
    for (const card of cards) {
      expect(revisions.find((revision) => revision.card_id === card.id)).toMatchObject({
        seq: 0, actor: 'restore', at: new Date(card.created_at).toISOString(), changes: initialChanges(card),
        images_added: images.filter((image) => image.card_id === card.id).map(revisionImage),
      })
    }
  })

  it('supplies a revision 0 to a card the file holds no history for, and keeps the rest as recorded', () => {
    const { note, binned, backUp, restore } = journal()
    writeImageFiles()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { card_revisions: { card_id: string }[] }
    fs.writeFileSync(file, JSON.stringify({ ...parsed, card_revisions: parsed.card_revisions.filter((revision) => revision.card_id !== binned.id) }))
    restore(stored.name)
    const revisions = listAllRevisions(temp.db)
    expect(revisions.filter((revision) => revision.card_id === note.id).map((revision) => revision.actor)).toEqual(['owner', 'owner'])
    expect(revisions.filter((revision) => revision.card_id === binned.id).map((revision) => [revision.seq, revision.actor])).toEqual([[0, 'restore']])
  })

  it('refuses a file with a revision twice, a place twice, or a revision of a card it does not hold', () => {
    const { note } = journal()
    const backup = exportJournal(temp.db, NOW)
    const rows = backup.card_revisions ?? []
    const [row] = rows
    if (row === undefined) throw new Error('the journal above holds revisions')
    expect(BackupSchema.safeParse(backup).success).toBe(true)
    const refused = (change: object): boolean => !BackupSchema.safeParse({ ...backup, ...change }).success
    expect(refused({ card_revisions: [...rows, row] })).toBe(true)
    expect(refused({ card_revisions: [...rows, { ...row, id: 999 }] })).toBe(true)
    expect(refused({ card_revisions: [...rows, { ...row, id: 999, seq: 7, card_id: testId('ghost') }] })).toBe(true)
    expect(refused({ card_revisions: [...rows, { ...row, id: 999, seq: 7, actor: 'guard' }] })).toBe(true)
    // A new revision written after a restore never takes an id the file gave back.
    appendRevision(temp.db, { cardId: note.id, written: { by: 'owner' }, at: LATER, imagesAdded: [{ path: 'x.png', name: null }] })
    expect(new Set(listAllRevisions(temp.db).map((one) => one.id)).size).toBe(listAllRevisions(temp.db).length)
  })
})
