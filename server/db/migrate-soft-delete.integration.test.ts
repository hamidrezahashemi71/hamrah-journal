import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { listImagesByCard } from '../repository/card-images.ts'
import { getCard, listCardsByDay } from '../repository/cards.ts'
import { makeAccount, makeCard, makeImage } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { migrate, MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0007 against a journal that already has cards and screenshots in it** (14e, D-218).
 *
 * §7's rule for a migration, as 0005's and 0006's tests apply it: stop at 0006, write a card and its image the way
 * 0006 left the table, then meet the real directory. On his journal that is every card he has written, and the
 * question is whether each one keeps every column and every image, and reads as not deleted.
 */
const BEFORE_0007 = [
  '0001_init.sql',
  '0002_plan_and_instruments.sql',
  '0003_price_needs_its_instrument.sql',
  '0004_index_plan_link.sql',
  '0005_account_thresholds.sql',
  '0006_daily_loss_limit.sql',
]

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0007-'))
  for (const file of BEFORE_0007) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  }
  journal = openDb(path.join(temp.dataRoot, 'at-0006.db'))
  expect(migrate(journal, scratch)).toEqual(BEFORE_0007)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

/** An INSERT naming every column except the one 0007 adds — the table as 0006 left it. */
function insertAt0006(table: string, row: Record<string, unknown>): void {
  const columns = Object.keys(row).filter((column) => column !== 'deleted_at')
  journal
    .prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`)
    .run(Object.fromEntries(columns.map((column) => [column, row[column]])))
}

describe('0007 on a journal that already exists', () => {
  it('keeps every card and every image, each card live', () => {
    const account = createAccount(journal, makeAccount())
    const card = makeCard(account.id, { body: 'written before the soft delete' })
    const image = makeImage(card.id)
    insertAt0006('cards', card)
    insertAt0006('card_images', image)

    expect(migrate(journal, MIGRATIONS_DIR)[0]).toBe('0007_soft_delete.sql')

    expect(getCard(journal, card.id)).toEqual({ ...card, deleted_at: null })
    expect(listCardsByDay(journal, account.id, card.day).map((row) => row.id)).toEqual([card.id])
    expect(listImagesByCard(journal, card.id)).toEqual([image])
  })

  it('adds the column and nothing else — no rebuild, so every index is still there', () => {
    const indexes = () =>
      journal.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' ORDER BY name").all()
    const before = indexes()
    migrate(journal, MIGRATIONS_DIR)
    expect(indexes()).toEqual(before)

    const columns = journal.prepare("SELECT name, type, \"notnull\" FROM pragma_table_info('cards') WHERE name = 'deleted_at'").all()
    expect(columns).toEqual([{ name: 'deleted_at', type: 'TEXT', notnull: 0 }])
  })
})
