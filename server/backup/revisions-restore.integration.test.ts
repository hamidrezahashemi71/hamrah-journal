import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { initialChanges } from '../../shared/card-revisions/diff.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { CardRevision } from '../../shared/schemas/card-revision.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCardImage } from '../repository/card-images.ts'
import { appendRevision, listAllRevisions, revisionImage } from '../repository/card-revisions.ts'
import { createCard, listAllCards, updateCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { INSTANT, makeAccount, makeCard, makeImage, makeTradeCard, testId } from '../test-support/fixtures.ts'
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

/**
 * **0092 across a backup and a restore** (SETUP-BULK-1, D-1186): the mark of a bulk change travels with its row, a file from before
 * it reads as no mark, and every mark the table would refuse half way through is refused before anything is touched.
 *
 * Red-proofs, each against this file alone: the restore's INSERT without the two columns; `listAllRevisions` without them.
 */
describe('0092 across a restore', () => {
  const BATCH = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'

  /** Two trades moved to a play by one batch through the real writer, the first put back by its undo. */
  function batched() {
    const held = journal()
    const account = createAccount(temp.db, makeAccount({ name: 'Batched' }))
    const [one, two] = [0, 1].map((index) => createCard(temp.db, makeTradeCard(account.id, { sort_index: index }), { by: 'owner' }))
    if (one === undefined || two === undefined) throw new Error('two trades')
    for (const card of [one, two]) updateCard(temp.db, card.id, { setup_id: 'NONE' }, LATER, { by: 'owner', batch: { id: BATCH, role: 'CHANGE' } })
    updateCard(temp.db, one.id, { setup_id: null }, LATER, { by: 'owner', batch: { id: BATCH, role: 'UNDO' } })
    writeImageFiles()
    return { ...held, one, two }
  }
  const marks = (): unknown[] => listAllRevisions(temp.db).filter((row) => row.batch_id !== null).map((row) => [row.card_id, row.batch_id, row.batch_role])

  it('carries a batch and its undo, row for row — what the writer took, a backup takes', () => {
    const { one, two, backUp, restore } = batched()
    const before = listAllRevisions(temp.db)
    const rows = marks()
    expect(rows).toEqual([[one.id, BATCH, 'CHANGE'], [two.id, BATCH, 'CHANGE'], [one.id, BATCH, 'UNDO']])
    const { name } = backUp()
    updateCard(temp.db, two.id, { setup_id: null }, LATER, { by: 'owner', batch: { id: BATCH, role: 'UNDO' } })
    restore(name)
    expect(listAllRevisions(temp.db)).toEqual(before)
    expect(marks()).toEqual(rows)
  })

  it('reads a file from before it as no mark at all, and restores it', () => {
    const { backUp, restore } = batched()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { card_revisions: Record<string, unknown>[] }
    const before0092 = parsed.card_revisions.map(({ batch_id, batch_role, ...row }) => { expect([batch_id, batch_role]).not.toContain(undefined); return row })
    fs.writeFileSync(file, JSON.stringify({ ...parsed, card_revisions: before0092 }))
    restore(stored.name)
    expect(marks()).toEqual([])
    expect(listAllRevisions(temp.db)).toHaveLength(before0092.length)
  })

  it('refuses, before any write, every mark the table would refuse — and the two it cannot see', () => {
    const { note, one, two, backUp, restore } = batched()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { card_revisions: CardRevision[] }
    const rows = parsed.card_revisions
    const now = listAllRevisions(temp.db)
    /** The file with one row changed: what a restore of it says, and that the journal is as it was. */
    const refused = (which: (row: CardRevision) => boolean, change: Record<string, unknown>): string => {
      fs.writeFileSync(file, JSON.stringify({ ...parsed, card_revisions: rows.map((row) => (which(row) ? { ...row, ...change } : row)) }))
      let said = 'restored'
      try { restore(stored.name) } catch (error) { said = (error as Error).message }
      expect(listAllRevisions(temp.db)).toEqual(now)
      return said
    }
    const marked = (card: { id: string }, role: string) => (row: CardRevision): boolean => row.card_id === card.id && row.batch_role === role
    const edited = (row: CardRevision): boolean => row.card_id === note.id && row.seq === 1

    expect(refused(marked(two, 'CHANGE'), { batch_role: null })).toContain('holds half the mark of a bulk change')
    expect(refused(marked(two, 'CHANGE'), { batch_id: null })).toContain('holds half the mark of a bulk change')
    expect(refused(marked(two, 'CHANGE'), { actor: 'sync' })).toContain('is not an edit of his')
    expect(refused((row) => row.card_id === two.id && row.seq === 0, { batch_id: BATCH, batch_role: 'UNDO' })).toContain('is not an edit of his')
    expect(refused(marked(one, 'UNDO'), { batch_role: 'CHANGE' })).toContain(`is the second CHANGE of bulk change ${BATCH} on card ${one.id}`)
    expect(refused(marked(two, 'CHANGE'), { changes: [{ field: 'body', from: 'a', to: 'b' }] })).toContain('changes no play')
    expect(refused(edited, { batch_id: BATCH, batch_role: 'CHANGE', changes: [{ field: 'setup_id', from: null, to: 'NONE' }] })).toContain(`puts bulk change ${BATCH} on two accounts`)
    expect(refused(marked(two, 'CHANGE'), { batch_id: BATCH.toUpperCase() })).toContain('lower-case uuid')
    expect(refused(marked(two, 'CHANGE'), { batch_role: 'REDO' })).not.toBe('restored')
  })

  it('takes an undo whose change is not in the file: missing history never refuses a restore (D-605)', () => {
    const { one, backUp, restore } = batched()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { card_revisions: CardRevision[] }
    fs.writeFileSync(file, JSON.stringify({ ...parsed, card_revisions: parsed.card_revisions.filter((row) => !(row.card_id === one.id && row.batch_role === 'CHANGE')) }))
    restore(stored.name)
    expect(marks()).toHaveLength(2)
  })
})
