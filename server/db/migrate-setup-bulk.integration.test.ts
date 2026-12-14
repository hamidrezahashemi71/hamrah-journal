import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BatchIdSchema } from '../../shared/schemas/card-revision.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { insertCardBefore0091 } from '../test-support/cards-before-0091.ts'
import { makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0092 on a journal that already exists** (SETUP-BULK-1, D-1186): two nullable columns on `card_revisions`, two partial
 * indexes and one trigger — no row moved or rewritten, no other object touched — and what the table itself holds, by raw SQL, for
 * a restore inserts rows directly.
 *
 * **The CHECKs, the index and the trigger are asked on the latest schema**, never on one stopped at 0092: a later rebuild of
 * `card_revisions` that forgets one goes red here. A CHECK is asked by an INSERT: on an UPDATE the trigger answers first.
 *
 * Red-proofs, each against this file alone: `card_revision_batch_is_his_edit`, each hyphen of the id, either index and the trigger
 * taken out of the DDL; a back-fill; a later rebuild that loses the AUTOINCREMENT.
 */
const MIGRATION = '0092_setup_bulk.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const BATCH = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
const OTHER = '3f2504e0-4f89-41d3-9a0c-0305e82c3302'
const AT = '2026-12-14T18:00:00.000Z'

const INSERT = `INSERT INTO card_revisions (card_id, at, actor, changes, images_added, images_removed, seq) VALUES (?, ?, ?, ?, '[]', '[]', ?)`
const PLAY = '[{"field":"setup_id","from":null,"to":"NONE"}]'

let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

describe('0092 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  let accountId: string
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0092-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0091.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
    accountId = createAccount(journal, makeAccount({ name: 'Alpari-25K' })).id
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })
  const apply = (): void => {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
  }
  const schema = (): { name: string; sql: string | null }[] => journal.prepare("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all() as { name: string; sql: string | null }[]
  const everything = (): Record<string, unknown[]> => {
    const tables = (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations' ORDER BY name").all() as { name: string }[]).map((row) => row.name)
    return Object.fromEntries(tables.map((table) => [table, journal.prepare(`SELECT * FROM ${table}`).all()]))
  }

  it('is the one after 0091', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0091_feed_move.sql')
  })

  it('adds the two, NULL on every row by every actor, two indexes and one trigger — and moves or rewrites nothing in any table', () => {
    const card = insertCardBefore0091(journal, makeCard(accountId, { kind: 'NOTE', timeframe: null })).id
    for (const [seq, actor] of (['system', 'owner', 'sync', 'restore'] as const).entries()) journal.prepare(INSERT).run(card, AT, actor, PLAY, seq)
    const [objects, before] = [schema(), everything()]
    expect(before.card_revisions).toHaveLength(4)

    apply()

    const added = ['card_revisions_batch_rows_are_final', 'idx_card_revisions_batch', 'uq_card_revisions_card_batch_role']
    expect(schema().map((object) => object.name).filter((name) => !objects.some((object) => object.name === name)).sort()).toEqual(added)
    expect(schema().filter((object) => !added.includes(object.name) && object.sql !== objects.find((one) => one.name === object.name)?.sql).map((object) => object.name)).toEqual(['card_revisions'])
    expect(everything()).toEqual({ ...before, card_revisions: before.card_revisions?.map((row) => ({ ...(row as object), batch_id: null, batch_role: null })) })
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
    // The id the next row takes is above every one before it: "the last batch" is the one with the greatest id.
    const last = Number(journal.prepare(INSERT).run(card, AT, 'owner', PLAY, 9).lastInsertRowid)
    expect(last).toBe(Math.max(...(before.card_revisions ?? []).map((row) => (row as { id: number }).id)) + 1)
  })
})

describe('what the table holds, on the latest schema', () => {
  let cardId: string
  beforeEach(() => {
    const account = createAccount(temp.db, makeAccount({ name: 'Alpari-25K' }))
    cardId = createCard(temp.db, makeCard(account.id, { id: testId('card'), kind: 'NOTE', timeframe: null }), { by: 'owner' }).id
  })
  let seq = 0
  const insert = (row: { batch?: unknown; role?: unknown; actor?: string; seq?: number; card?: string } = {}): number =>
    Number(temp.db.prepare(`INSERT INTO card_revisions (card_id, at, actor, changes, images_added, images_removed, seq, batch_id, batch_role) VALUES (?, ?, ?, ?, '[]', '[]', ?, ?, ?)`)
      .run(row.card ?? cardId, AT, row.actor ?? 'owner', PLAY, row.seq ?? ++seq, row.batch === undefined ? BATCH : row.batch, row.role === undefined ? 'CHANGE' : row.role).lastInsertRowid)
  /** Whether the table takes the row — and, when it does not, what it names. */
  const asked = (row: Parameters<typeof insert>[0] = {}): string => {
    try {
      insert(row)
      return 'taken'
    } catch (error) {
      return (error as Error).message.replace('CHECK constraint failed: ', '')
    }
  }

  it('takes a change and its undo, and a row that is neither', () => {
    expect([asked(), asked({ role: 'UNDO' }), asked({ batch: null, role: null }), asked({ batch: OTHER })]).toEqual(['taken', 'taken', 'taken', 'taken'])
  })

  // What the schema lets through a backup's pre-flight, the table must take — and the other way round: one shape, held twice.
  it.each([
    ['35 characters', BATCH.slice(1)], ['37', `${BATCH}0`], ['the first hyphen out of place', '3f2504e04-f89-41d3-9a0c-0305e82c3301'], ['the second', '3f2504e0-4f894-1d3-9a0c-0305e82c3301'],
    ['the third', '3f2504e0-4f89-41d39-a0c-0305e82c3301'], ['the fourth', '3f2504e0-4f89-41d3-9a0c0-305e82c3301'], ['one hyphen too many', '3f2504e0-4f89-41d3-9a0c-0305e82c-301'],
    ['upper-case hex', BATCH.toUpperCase()], ['a letter past f', BATCH.replace('e', 'g')], ['a number', 36], ['bytes', Buffer.from(BATCH)],
    ['more behind a NUL', `${BATCH}\u0000x`], ['empty', ''],
  ])('refuses an id that is no lower-case uuid: %s', (_what, batch) => {
    expect(asked({ batch })).toBe('card_revision_batch_is_a_uuid')
    expect(BatchIdSchema.safeParse(batch).success).toBe(false)
  })

  it('takes an id the schema takes', () => {
    for (const batch of [BATCH, crypto.randomUUID(), '00000000-0000-0000-0000-000000000000']) expect([asked({ batch }), BatchIdSchema.safeParse(batch).success]).toEqual(['taken', true])
  })

  it('refuses a batch on a row that is not his edit: the sync’s, a restore’s, the system’s, and a creation', () => {
    expect(['sync', 'restore', 'system'].map((actor) => asked({ actor }))).toEqual(Array(3).fill('card_revision_batch_is_his_edit'))
    const fresh = createCard(temp.db, makeCard((temp.db.prepare('SELECT account_id FROM cards').pluck().get() as string), { kind: 'NOTE', timeframe: null }), 'as-recorded').id
    expect(asked({ card: fresh, seq: 0 })).toBe('card_revision_batch_is_his_edit')
  })

  it('refuses half a mark, and a role it does not know', () => {
    expect(asked({ role: null })).toBe('card_revision_batch_role_goes_with_its_batch')
    expect(asked({ batch: null })).toBe('card_revision_batch_role_goes_with_its_batch')
    expect(asked({ role: 'REDO' })).toBe('card_revision_batch_role_is_known')
  })

  it('holds one CHANGE and one UNDO per card and batch', () => {
    const twice = 'UNIQUE constraint failed: card_revisions.card_id, card_revisions.batch_id, card_revisions.batch_role'
    expect([asked(), asked()]).toEqual(['taken', twice])
    expect([asked({ role: 'UNDO' }), asked({ role: 'UNDO' })]).toEqual(['taken', twice])
  })

  it('keeps a batch’s row final: nothing on it is rewritten, and no plain row becomes one', () => {
    const [marked, plain] = [insert(), insert({ batch: null, role: null })]
    const final = 'card_revisions: a row of a bulk change is final — a later write gets its own row'
    for (const set of ["actor = 'sync'", 'seq = 99', "changes = '[]'", 'batch_id = NULL, batch_role = NULL', "images_added = '[]'"]) {
      expect(() => temp.db.prepare(`UPDATE card_revisions SET ${set} WHERE id = ?`).run(marked), set).toThrow(final)
    }
    expect(() => temp.db.prepare("UPDATE card_revisions SET batch_id = ?, batch_role = 'CHANGE' WHERE id = ?").run(OTHER, plain)).toThrow(final)
    expect(temp.db.prepare("UPDATE card_revisions SET images_added = '[]' WHERE id = ?").run(plain).changes, 'a plain row is joined as before').toBe(1)
  })

  it('keeps its two indexes and its trigger, never gives an id out twice, and is still what a card’s live revision points at', () => {
    const named = temp.db.prepare("SELECT name FROM sqlite_master WHERE tbl_name = 'card_revisions' AND type IN ('index', 'trigger') AND name LIKE '%batch%' ORDER BY name").pluck().all()
    expect(named).toEqual(['card_revisions_batch_rows_are_final', 'idx_card_revisions_batch', 'uq_card_revisions_card_batch_role'])
    const gone = insert() // the greatest id of the table, destroyed with its card
    const { account_id } = temp.db.prepare('SELECT account_id FROM cards WHERE id = ?').get(cardId) as { account_id: string }
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(cardId)
    const next = createCard(temp.db, makeCard(account_id, { id: testId('card'), kind: 'NOTE', timeframe: null }), 'as-recorded').id
    expect(insert({ card: next }), 'the high-water mark: "the last batch" is the one with the greatest id').toBeGreaterThan(gone)
    const pointers = (temp.db.pragma('foreign_key_list(cards)') as { table: string; from: string }[]).filter((key) => key.table === 'card_revisions')
    expect(pointers.map((key) => key.from)).toEqual(['live_revision_id'])
  })

  it('goes with its card, and leaves nothing behind', () => {
    insert()
    insert({ role: 'UNDO' })
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(cardId)
    expect(temp.db.prepare('SELECT COUNT(*) FROM card_revisions').pluck().get()).toBe(0)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })
})
