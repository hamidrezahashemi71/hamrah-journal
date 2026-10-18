import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import { createAccount } from '../repository/accounts.ts'
import { setStarred } from '../repository/card-star.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { createTag, listAllCardTags, listAllTags, setCardTags, updateTag } from '../repository/tags.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0036 across a backup and a restore** (FIELD-1D, D-593, D-594): his tags go with their account and a card's tags with
 * its card, so a backup that left them out would lose every one at the first restore. ★ is a column of the card and
 * rides with it. A file from before 0036 restores with no tags and every card unstarred; a file that puts a tag on a
 * card of another account is refused before anything is touched.
 */
const NOW = new Date(2026, 9, 18, 12, 0)
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

function journal() {
  const account = createAccount(temp.db, makeAccount())
  const note = createCard(temp.db, makeCard(account.id, { kind: 'NOTE', timeframe: null, body: 'London open' }), { by: 'owner' })
  const binned = createCard(temp.db, makeCard(account.id, { kind: 'NOTE', timeframe: null, body: 'Binned' }), { by: 'owner' })
  const news = createTag(temp.db, account.id, testId('tag'), { name: 'news', colour: 'blue', emoji: '📰' }, INSTANT)
  const old = createTag(temp.db, account.id, testId('tag'), { name: 'old', colour: 'slate', emoji: null }, INSTANT)
  setCardTags(temp.db, note.id, [news.id, old.id], INSTANT)
  setCardTags(temp.db, binned.id, [news.id], INSTANT)
  updateTag(temp.db, old.id, { archived: true }, INSTANT)
  setStarred(temp.db, note.id, true)
  deleteCard(temp.db, binned.id, INSTANT)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, note, binned, news, old, backUp, restore }
}

describe('0036 across a restore', () => {
  it('is carried by a backup: every tag, archived ones too, every card’s tag — a binned card’s too — and ★', () => {
    const { note, binned, news, old } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(backup.tags).toEqual(listAllTags(temp.db))
    expect(backup.tags?.find((tag) => tag.id === old.id)?.archived_at).toBe(INSTANT)
    expect(backup.card_tags).toHaveLength(3)
    expect(backup.card_tags).toEqual(expect.arrayContaining([{ card_id: binned.id, tag_id: news.id, added_at: INSTANT }]))
    expect(backup.cards.find((card) => card.id === note.id)?.starred).toBe(1)
  })

  it('comes back exactly: changes made after the backup are gone', () => {
    const { note, news, backUp, restore } = journal()
    const tags = listAllTags(temp.db)
    const cardTags = listAllCardTags(temp.db)
    const { name } = backUp()
    setCardTags(temp.db, note.id, [], INSTANT)
    updateTag(temp.db, news.id, { name: 'renamed' }, INSTANT)
    setStarred(temp.db, note.id, false)
    restore(name)
    expect(listAllTags(temp.db)).toEqual(tags)
    expect(listAllCardTags(temp.db)).toEqual(cardTags)
    expect(listAllCards(temp.db).find((card) => card.id === note.id)?.starred).toBe(1)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a file from before 0036 with no tags and every card unstarred', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { tags, card_tags, ...rest } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown> & { cards: Record<string, unknown>[] }
    expect([tags, card_tags].map((list) => (list as unknown[]).length)).toEqual([2, 3])
    // A file from before 0036: no ★ on any card either.
    const before0036 = { ...rest, cards: rest.cards.map((card) => Object.fromEntries(Object.entries(card).filter(([column]) => column !== 'starred'))) }
    expect(BackupSchema.safeParse(before0036).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0036))
    restore(stored.name)
    expect(listAllTags(temp.db)).toEqual([])
    expect(listAllCardTags(temp.db)).toEqual([])
    expect(listAllCards(temp.db).map((card) => card.starred)).toEqual([0, 0])
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses a file with a tag twice, a name twice whatever its capitals, a missing card or tag, or a tag on another account’s card', () => {
    const { note, news } = journal()
    const other = createAccount(temp.db, makeAccount())
    const theirs = createTag(temp.db, other.id, testId('tag'), { name: 'theirs', colour: 'jade', emoji: null }, INSTANT)
    const backup = exportJournal(temp.db, NOW)
    const tags = backup.tags ?? []
    const rows = backup.card_tags ?? []
    const [tag] = tags
    if (tag === undefined) throw new Error('the journal above holds tags')
    expect(BackupSchema.safeParse(backup).success).toBe(true)
    const refused = (change: object): boolean => !BackupSchema.safeParse({ ...backup, ...change }).success
    expect(refused({ tags: [...tags, tag] })).toBe(true)
    expect(refused({ tags: [...tags, { ...tag, id: testId('tag'), name: tag.name.toUpperCase() }] })).toBe(true)
    expect(refused({ tags: [...tags, { ...tag, id: testId('tag'), account_id: testId('ghost') }] })).toBe(true)
    expect(refused({ card_tags: [...rows, { card_id: testId('ghost'), tag_id: news.id, added_at: INSTANT }] })).toBe(true)
    expect(refused({ card_tags: [...rows, { card_id: note.id, tag_id: testId('ghost'), added_at: INSTANT }] })).toBe(true)
    expect(refused({ card_tags: [...rows, { card_id: note.id, tag_id: theirs.id, added_at: INSTANT }] })).toBe(true)
    expect(refused({ card_tags: [...rows, rows[0]] })).toBe(true)
  })
})
