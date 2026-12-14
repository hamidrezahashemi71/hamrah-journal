import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { initialChanges } from '../../shared/card-revisions/diff.ts'
import { CardRevisionSchema } from '../../shared/schemas/card-revision.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCardImage, listImagesByCard } from '../repository/card-images.ts'
import { AS_RECORDED, revisionImage } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { INSTANT, makeAccount, makeCard, makeImage, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { insertCardBefore0043 } from '../test-support/cards-before-0026.ts'
import { cardOfRow } from '../repository/card-columns.ts'

/**
 * **Migration 0037 against a journal that already exists** (FIELD-1E, D-602): every card — in the bin too — gets its
 * revision 0 from its current values, dated its `created_at`, actor `system`; **the SQL backfill and the TypeScript
 * `initialChanges` agree card for card**, so the two rules of "what a first value is" cannot drift; and the table's
 * CHECKs, raw, because a restore inserts rows directly.
 */
const MIGRATION = '0037_card_revisions.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0037-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0036.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal) // a trade's symbol is one its account defines (0027)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const migrate = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}
const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const insert = (row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  temp.db.prepare(`INSERT INTO card_revisions (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

describe('0037 on a journal that already exists', () => {
  it('is the one after 0036, and the one before 0038', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0036_owner_tags_and_stars.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0038_day_moods.sql')
  })

  it('gives every card a revision 0 equal to initialChanges, card for card — blanks, JSON, CRLF, images and the bin', () => {
    const account = createAccount(journal, makeAccount())
    const cards = [
      makeTradeCard(account.id, { setup_id: 'SP2L@1.0', checklist_answers: { 2: 'NO', 1: 'YES' }, mistake_tags: ['CHASED', 'MOVED_STOP'], plan_adherence: 'NO' }),
      makeCard(account.id, { kind: 'NOTE', timeframe: null, body: '   ' }),
      // Only a no-break space: a value to the backfill's `trim(…, char(32, 9, 10, 13))` and to `normalForm` alike.
      makeCard(account.id, { kind: 'NOTE', timeframe: null, body: '\u00a0' }),
      makeCard(account.id, { kind: 'NOTE', timeframe: null, body: 'line one\r\nline two  ', created_at: '2026-09-08T10:00:00+03:30' }),
      makeCard(account.id, { body: 'in the bin', deleted_at: INSTANT }),
    ]
    for (const card of cards) insertCardBefore0043(journal, card)
    const first = cards[0]
    if (first === undefined) throw new Error('no card')
    createCardImage(journal, makeImage(first.id, { sort_index: 1, original_name: 'second.png' }), AS_RECORDED)
    createCardImage(journal, makeImage(first.id, { sort_index: 0, original_name: null }), AS_RECORDED)

    migrate()

    // Read raw, each row through the schema: a journal at 0037 has no 0092 column, and both default to null.
    const parsed = (value: unknown): unknown => (typeof value === 'string' ? JSON.parse(value) : value)
    const revisions = (journal.prepare('SELECT * FROM card_revisions ORDER BY id').all() as Record<string, unknown>[]).map((row) =>
      CardRevisionSchema.parse({ ...row, changes: parsed(row.changes), images_added: parsed(row.images_added), images_removed: parsed(row.images_removed) }))
    expect(revisions).toHaveLength(cards.length)
    // Read raw and parsed, as `cardOfRow` reads any row: a journal at 0037 has no 0043 column, and each defaults to null.
    for (const card of (journal.prepare('SELECT * FROM cards').all()).map(cardOfRow)) {
      const row = revisions.find((revision) => revision.card_id === card.id)
      expect(row, card.body).toEqual({
        id: row?.id, card_id: card.id, at: new Date(card.created_at).toISOString(), actor: 'system', seq: 0,
        changes: initialChanges(card), images_added: listImagesByCard(journal, card.id).map(revisionImage), images_removed: [], batch_id: null, batch_role: null,
      })
    }
    // Written in the order the cards were created: the earliest card holds the first id.
    expect(revisions[0]?.card_id).toBe(cards[3]?.id)
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('keeps every card as it was', () => {
    const account = createAccount(journal, makeAccount())
    insertCardBefore0043(journal, makeTradeCard(account.id))
    const before = journal.prepare('SELECT * FROM cards ORDER BY id').all()
    migrate()
    expect(journal.prepare('SELECT * FROM cards ORDER BY id').all()).toEqual(before)
  })
})

describe('card_revisions, at the table', () => {
  const card = (): string => createCard(temp.db, makeCard(createAccount(temp.db, makeAccount()).id), AS_RECORDED).id
  const row = (cardId: string, over: Record<string, unknown> = {}) => ({
    card_id: cardId, at: '2026-10-18T14:30:00.000Z', actor: 'owner', changes: '[{"field":"body","from":"a","to":"b"}]', images_added: '[]', images_removed: '[]', seq: 1, ...over,
  })

  it.each([
    ['an instant that is not UTC', { at: '2026-10-18T18:00:00+03:30' }, 'card_revision_at_is_utc'],
    ['an actor it does not know', { actor: 'guard' }, 'card_revision_actor_is_known'],
    ['changes that are not a list', { changes: '{}' }, 'card_revision_changes_is_an_array'],
    ['images that are not JSON', { images_added: 'chart.png' }, 'card_revision_images_added_is_an_array'],
    ['a negative place', { seq: -1 }, 'card_revision_seq_is_a_place'],
    ['an edit that changed nothing', { changes: '[]' }, 'card_revision_after_creation_changes_something'],
  ])('refuses %s', (_label, over, constraint) => {
    expect(() => { insert(row(card(), over)) }).toThrow(refusedBy(constraint))
  })

  it('takes an empty creation, holds (card, seq) once, and goes with its card', () => {
    const id = card()
    insert(row(id, { seq: 0, changes: '[]' }))
    expect(() => { insert(row(id, { seq: 0 })) }).toThrow(/UNIQUE constraint failed/)
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(id)
    expect((temp.db.prepare('SELECT COUNT(*) AS n FROM card_revisions').get() as { n: number }).n).toBe(0)
  })
})
