import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { listImagesByCard } from '../repository/card-images.ts'
import { CARD_COLUMNS_SINCE_0017, makeAccount, makeCard, makeImage } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'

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
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE_0007)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

/**
 * An INSERT naming every column the table had at 0006 — so every column added *after* it is filtered
 * out, not just 0007's. `mt5_ticket` joined the list on day 18 (0008) and 0012's three on day 21B; the
 * fixture is typed as a `Card` and so grows a key for every new column, while this database is
 * deliberately an old one. **This list is the price of that, and it is the right price:** the
 * alternative is a fixture that stops being a `Card`, which is what makes the rest of the suite notice
 * a new column at all.
 */
const ADDED_AFTER_0006 = ['deleted_at', 'mt5_ticket', 'mt5_account_number', 'commission_minor', 'swap_minor', 'mt5_broker_time', 'settles_card_id', 'amount_minor', 'archived_at', ...CARD_COLUMNS_SINCE_0017]

/** A fixture without the columns a later migration added — the row as this database can hold it. */
function omit(row: Record<string, unknown>, columns: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([column]) => !columns.includes(column)))
}

function insertAt0006(table: string, row: Record<string, unknown>): void {
  const columns = Object.keys(row).filter((column) => !ADDED_AFTER_0006.includes(column))
  journal
    .prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`)
    .run(Object.fromEntries(columns.map((column) => [column, row[column]])))
}

/**
 * **0007 and nothing after it.** Both cases below are titled for 0007, so 0007 is all that may run: with
 * the whole directory they would assert states that later migrations produce, which is how the index case
 * came to fail naming 0007 for 0008's index. See the note on that case.
 */
function applyOnly0007(): string[] {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, '0007_soft_delete.sql'), path.join(scratch, '0007_soft_delete.sql'))
  return migrateDeliberately(journal, scratch)
}

describe('0007 on a journal that already exists', () => {
  it('keeps every card and every image, each card live', () => {
    // Raw, like the card: `createAccount` writes `mt5_account_number`, which 0008 adds.
    const account = makeAccount()
    insertAt0006('accounts', account)
    const card = makeCard(account.id, { body: 'written before the soft delete' })
    const image = makeImage(card.id)
    insertAt0006('cards', card)
    insertAt0006('card_images', image)

    expect(applyOnly0007()).toEqual(['0007_soft_delete.sql'])

    // Read raw: the repository's SELECT names `mt5_ticket`, which 0008 adds, so it is ahead of this
    // database. Every column the card had, unchanged, and the one 0007 adds reading as not deleted.
    expect(journal.prepare('SELECT * FROM cards WHERE id = ?').get(card.id)).toEqual({
      ...omit(card, ADDED_AFTER_0006),
      deleted_at: null,
    })
    expect(journal.prepare('SELECT id FROM cards WHERE account_id = ? AND day = ?').all(account.id, card.day)).toEqual([
      { id: card.id },
    ])
    // `card_images` has never changed shape, so its repository still fits this table.
    expect(listImagesByCard(journal, card.id)).toEqual([image])
  })

  /**
   * **This test's subject is 0007, so it stops at 0007** — corrected on day 18.
   *
   * It read `migrateDeliberately(journal, MIGRATIONS_DIR)`, which applies everything after 0006 rather than 0007
   * alone, so it was really asserting "no migration from here to the end of the directory adds an index
   * to `cards`". That held by luck until 0008, whose whole point is an index (D-235), and then the test
   * failed naming 0007 for something 0007 does not do.
   *
   * Copying 0007 into the scratch directory the setup already builds makes the claim in the title the
   * claim being made. The index 0008 adds is asserted where it belongs, in `migrate.integration.test.ts`.
   */
  it('adds the column and nothing else — no rebuild, so every index is still there', () => {
    const indexes = () =>
      journal.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' ORDER BY name").all()
    const before = indexes()
    expect(applyOnly0007()).toEqual(['0007_soft_delete.sql'])
    expect(indexes()).toEqual(before)

    const columns = journal.prepare("SELECT name, type, \"notnull\" FROM pragma_table_info('cards') WHERE name = 'deleted_at'").all()
    expect(columns).toEqual([{ name: 'deleted_at', type: 'TEXT', notnull: 0 }])
  })
})
