import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { insertCardBefore0036 } from '../test-support/cards-before-0026.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0036 against a journal that already exists, and its two tables and one column held at the table**
 * (FIELD-1D, D-593, D-594): raw SQL for every CHECK, because a restore inserts rows directly; a name once per account
 * regardless of capitals; and every cascade — a tag with its account, a card's tag with its card and with its tag.
 */
const MIGRATION = '0036_owner_tags_and_stars.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0036-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0035.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const count = (db: Db, table: string): number => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

const tagRow = (accountId: string, over: Record<string, unknown> = {}) => ({
  id: testId('tag'), account_id: accountId, name: 'news', colour: 'jade', emoji: null, archived_at: null, sort_order: 0,
  created_at: INSTANT, ...over,
})

describe('0036 on a journal that already exists', () => {
  it('is the one after 0035', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0035_reminders_telegram_hygiene.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe(BEFORE.at(-1))
  })

  it('keeps every account and card, reads every card unstarred, and starts its two tables empty', () => {
    const account = createAccount(journal, makeAccount())
    const card = makeCard(account.id, { kind: 'NOTE', timeframe: null })
    insertCardBefore0036(journal, card)
    const before = journal.prepare('SELECT * FROM cards ORDER BY id').all()
    const accounts = listAccounts(journal)
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(listAccounts(journal)).toEqual(accounts)
    expect(journal.prepare('SELECT * FROM cards ORDER BY id').all()).toEqual(before.map((row) => ({ ...(row as object), starred: 0 })))
    expect(journal.prepare('SELECT starred FROM cards WHERE id = ?').get(card.id)).toEqual({ starred: 0 })
    for (const table of ['tags', 'card_tags']) expect(count(journal, table)).toBe(0)
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('tags, at the table', () => {
  const account = (): string => createAccount(temp.db, makeAccount()).id

  it.each([
    ['a plain one', {}],
    ['one with an emoji, archived, later in the list', { emoji: '🔥', archived_at: INSTANT, sort_order: 7 }],
    ['a Persian name of twenty characters', { name: 'ب'.repeat(20) }],
    ['every chip colour', { colour: 'slate' }],
  ])('takes %s', (_label, over) => {
    expect(() => { insert(temp.db, 'tags', tagRow(account(), over)) }).not.toThrow()
  })

  it.each([
    ['an empty name', { name: '' }, 'tag_name_is_short_and_trimmed'],
    ['a name of 21 characters', { name: 'a'.repeat(21) }, 'tag_name_is_short_and_trimmed'],
    ['a name with spaces around it', { name: ' news ' }, 'tag_name_is_short_and_trimmed'],
    ['a name of two lines', { name: 'a\nb' }, 'tag_name_is_short_and_trimmed'],
    ['a name with a carriage return or a tab', { name: 'a\rb\tc' }, 'tag_name_is_short_and_trimmed'],
    ['a colour outside the palette', { colour: 'red' }, 'tag_colour_is_a_chip_colour'],
    ['an empty emoji', { emoji: '' }, 'tag_emoji_is_short'],
    ['an emoji that is a sentence', { emoji: 'not an emoji' }, 'tag_emoji_is_short'],
    ['an archive time with no offset', { archived_at: '2026-10-18T10:00:00' }, 'tag_archived_at_is_an_instant'],
    ['a negative place', { sort_order: -1 }, 'tag_sort_order_is_a_place'],
    ['a short id', { id: 'tag-1' }, 'tag_id_is_an_id'],
  ])('refuses %s', (_label, over, constraint) => {
    expect(() => { insert(temp.db, 'tags', tagRow(account(), over)) }).toThrow(refusedBy(constraint))
  })

  it('holds a name once per account regardless of capitals — an archived one too — and lets another account use it', () => {
    const one = account()
    insert(temp.db, 'tags', tagRow(one, { name: 'News', archived_at: INSTANT }))
    expect(() => { insert(temp.db, 'tags', tagRow(one, { name: 'nEWS' })) }).toThrow(/UNIQUE constraint failed/)
    expect(() => { insert(temp.db, 'tags', tagRow(account(), { name: 'news' })) }).not.toThrow()
  })

  it('goes with its account', () => {
    const one = account()
    insert(temp.db, 'tags', tagRow(one))
    deleteAccount(temp.db, temp.mediaRoot, one)
    expect(count(temp.db, 'tags')).toBe(0)
  })
})

describe('card_tags and cards.starred, at the table', () => {
  const setup = (): { card: string; tag: string } => {
    const accountId = createAccount(temp.db, makeAccount()).id
    const card = createCard(temp.db, makeCard(accountId, { kind: 'NOTE', timeframe: null }), { by: 'owner' }).id
    const row = tagRow(accountId)
    insert(temp.db, 'tags', row)
    return { card, tag: row.id }
  }

  it('takes a card’s tag once, and refuses it twice or with no offset on its time', () => {
    const { card, tag } = setup()
    insert(temp.db, 'card_tags', { card_id: card, tag_id: tag, added_at: INSTANT })
    expect(() => { insert(temp.db, 'card_tags', { card_id: card, tag_id: tag, added_at: INSTANT }) }).toThrow(/UNIQUE constraint failed/)
    const other = setup()
    expect(() => { insert(temp.db, 'card_tags', { card_id: other.card, tag_id: other.tag, added_at: '2026-10-18' }) })
      .toThrow(refusedBy('card_tag_added_at_is_an_instant'))
  })

  it('refuses a tag or a card that does not exist', () => {
    const { card, tag } = setup()
    expect(() => { insert(temp.db, 'card_tags', { card_id: card, tag_id: testId('none'), added_at: INSTANT }) }).toThrow(/FOREIGN KEY/)
    expect(() => { insert(temp.db, 'card_tags', { card_id: testId('none'), tag_id: tag, added_at: INSTANT }) }).toThrow(/FOREIGN KEY/)
  })

  it('goes with its card and with its tag', () => {
    const one = setup()
    insert(temp.db, 'card_tags', { card_id: one.card, tag_id: one.tag, added_at: INSTANT })
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(one.card)
    expect(count(temp.db, 'card_tags')).toBe(0)
    const two = setup()
    insert(temp.db, 'card_tags', { card_id: two.card, tag_id: two.tag, added_at: INSTANT })
    temp.db.prepare('DELETE FROM tags WHERE id = ?').run(two.tag)
    expect(count(temp.db, 'card_tags')).toBe(0)
  })

  it('reads 0 or 1 for the star and nothing else', () => {
    const { card } = setup()
    expect(() => temp.db.prepare('UPDATE cards SET starred = 1 WHERE id = ?').run(card)).not.toThrow()
    expect(() => temp.db.prepare('UPDATE cards SET starred = 2 WHERE id = ?').run(card)).toThrow(refusedBy('card_starred_is_a_flag'))
  })
})
