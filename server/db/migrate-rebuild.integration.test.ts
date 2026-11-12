import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { createCardImage } from '../repository/card-images.ts'
import { AS_RECORDED } from '../repository/card-revisions.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { makeAccount, makeCard, makeImage } from '../test-support/fixtures.ts'
import { makeTempDb, migrationVersions, type TempDb } from '../test-support/temp-db.ts'

/**
 * **The migration that can silently delete every screenshot.**
 *
 * SQLite cannot `ALTER` a CHECK constraint, so widening `kind IN (…)` — which every new card kind
 * needs (ARCHITECTURE.md §3) — means the documented table rebuild, and that rebuild ends in
 * `DROP TABLE cards`. Three facts compound:
 *
 *   1. `openDb` sets `PRAGMA foreign_keys = ON` on every connection, so the cascades are real.
 *   2. `DROP TABLE` with foreign keys on performs an implicit `DELETE FROM` first, which fires
 *      `card_images.card_id … ON DELETE CASCADE`. Every image row goes; the files stay on disk.
 *   3. `PRAGMA foreign_keys` is **a no-op inside a transaction**, and `migrate()` wraps every
 *      migration in one — so a migration cannot protect itself. The runner has to.
 *
 * The damage is invisible: the migration reports success and nothing is wrong until an old day is
 * opened and the screenshots are gone.
 *
 * So this file tests the **runner**, not any particular migration. It was written before 0002 had
 * any content in it, against a stub that does nothing but the rebuild — the cheapest possible
 * proof, and one that keeps working every future time a CHECK constraint has to change.
 */

let temp: TempDb
let scratch: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-migrations-'))
})

afterEach(() => {
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

/**
 * A migration file in a directory of its own.
 *
 * `migrate(db, dir)` reads only the directory it is given, and `schema_migrations` already records
 * `0001_init.sql` from `makeTempDb`, so a scratch directory holding one file applies exactly that
 * file to a fully-migrated database.
 *
 * **Numbered 9xxx, so the fixture is the newest migration**, as a real one is: a folder whose newest file sorts before
 * the journal's newest is older code, and `migrate()` refuses it as `ahead` (DEPLOY-1, D-970).
 */
function writeMigration(name: string, sql: string): void {
  fs.writeFileSync(path.join(scratch, name), sql, 'utf8')
}

/**
 * A rebuild of `cards`, written out in full rather than borrowed from a real migration.
 *
 * What is being tested is the **procedure**, not any particular schema change, so this stays a
 * fixed piece of DDL that never tracks whatever the newest migration happens to do. It rebuilds
 * the table to 0001's shape, which is a downgrade once 0002 has run — irrelevant here, because
 * every assertion below is about rows surviving, not about columns.
 *
 * Note the order — create `cards_new`, copy, `DROP TABLE cards`, rename. Never
 * `ALTER TABLE cards RENAME TO cards_old`: modern SQLite rewrites foreign-key clauses in *other*
 * tables when a table is renamed, so `card_images` would be left pointing at `cards_old`. That is
 * a second silent corruption, and unlike this one it is permanent.
 */
const REBUILD_CARDS = `
CREATE TABLE cards_new (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,
  kind          TEXT NOT NULL,
  occurred_at   TEXT NOT NULL,
  timeframe     TEXT,
  body          TEXT NOT NULL DEFAULT '',
  profit_minor  INTEGER,
  loss_minor    INTEGER,
  sort_index    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

INSERT INTO cards_new
SELECT id, account_id, day, kind, occurred_at, timeframe, body,
       profit_minor, loss_minor, sort_index, created_at, updated_at
  FROM cards;

DROP TABLE cards;
ALTER TABLE cards_new RENAME TO cards;

CREATE INDEX idx_cards_account_day ON cards(account_id, day, sort_index);
`

/** One account, one card, two screenshots — the smallest journal a rebuild can destroy. */
function seedJournal(): { cardId: string } {
  const account = createAccount(temp.db, makeAccount())
  const card = createCard(temp.db, makeCard(account.id), { by: 'owner' })
  createCardImage(temp.db, makeImage(card.id, { sort_index: 0 }), { by: 'owner' })
  createCardImage(temp.db, makeImage(card.id, { sort_index: 1 }), { by: 'owner' })
  return { cardId: card.id }
}

function countImages(): number {
  return (temp.db.prepare('SELECT COUNT(*) AS n FROM card_images').get() as { n: number }).n
}

describe('a migration that rebuilds the cards table', () => {
  it('keeps every image row — the cascade must not fire on DROP TABLE', () => {
    const { cardId } = seedJournal()
    expect(countImages()).toBe(2)

    writeMigration('9002_stub_rebuild.sql', REBUILD_CARDS)
    expect(migrateDeliberately(temp.db, scratch)).toEqual(['9002_stub_rebuild.sql'])

    expect(countImages()).toBe(2)

    // And they still resolve — a surviving row pointing at nothing would be the same data loss
    // wearing a different hat (SPEC.md §5: any orphan row is a bug).
    const joined = temp.db
      .prepare('SELECT COUNT(*) AS n FROM card_images JOIN cards ON cards.id = card_images.card_id')
      .get() as { n: number }
    expect(joined.n).toBe(2)

    const owners = temp.db
      .prepare('SELECT DISTINCT card_id FROM card_images')
      .all()
      .map((row) => (row as { card_id: string }).card_id)
    expect(owners).toEqual([cardId])
  })

  it('leaves the cards themselves intact', () => {
    seedJournal()
    writeMigration('9002_stub_rebuild.sql', REBUILD_CARDS)
    migrateDeliberately(temp.db, scratch)

    const cards = (temp.db.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }).n
    expect(cards).toBe(1)
  })

  /**
   * The index goes with the table, and nothing says so.
   *
   * `DROP TABLE` drops that table's indexes too. A rebuild that forgets to recreate them leaves a
   * database that is correct and slow, with no error anywhere — which is why the index assertion
   * in `migrate.integration.test.ts` is exact rather than a `toContain`.
   */
  it('has the day index back afterwards', () => {
    seedJournal()
    writeMigration('9002_stub_rebuild.sql', REBUILD_CARDS)
    migrateDeliberately(temp.db, scratch)

    const index = temp.db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?`)
      .get('idx_cards_account_day')
    expect(index).toBeDefined()
  })
})

/**
 * **The real migrations, run against a database that already has rows in it.**
 *
 * Everything above tests the *procedure* against a stub. That leaves a gap `data-integrity-reviewer`
 * found and which is worth naming precisely, because it is ARCHITECTURE.md §7's pattern exactly:
 * `makeTempDb` creates an empty database and migrates it, so in every other test in this repo the
 * `cards` rebuild runs over an **empty table**. The literal
 * `INSERT INTO cards_new (…) SELECT (…) FROM cards` in `0002_plan_and_instruments.sql` had never
 * copied a single row anywhere the suite could see.
 *
 * It had copied rows twice in reality — the live journal and the e2e database — and both survived.
 * But "it worked when I watched it" is not a regression test, and this is the one file where a
 * silent column mismatch costs screenshots.
 *
 * So: build a database at the FIRST migration only, put a real journal in it through the
 * repositories, then apply the real migrations directory and check that everything came through
 * unchanged.
 */
/**
 * `cards` as the FIRST migration defined it — the twelve columns every existing journal holds.
 *
 * Written out rather than taken from `server/repository/cards.ts`, which is the point: that list
 * has moved on, and a row inserted through today's repository would carry columns the old table
 * has never heard of. This is what the old code could actually write.
 */
const LEGACY_CARD_COLUMNS = [
  'id',
  'account_id',
  'day',
  'kind',
  'occurred_at',
  'timeframe',
  'body',
  'profit_minor',
  'loss_minor',
  'sort_index',
  'created_at',
  'updated_at',
] as const

function insertLegacyCard(db: Db, card: Card): void {
  const row = Object.fromEntries(
    LEGACY_CARD_COLUMNS.map((column) => [column, (card as Record<string, unknown>)[column]]),
  )

  db.prepare(
    `INSERT INTO cards (${LEGACY_CARD_COLUMNS.join(', ')})
     VALUES (${LEGACY_CARD_COLUMNS.map((column) => `@${column}`).join(', ')})`,
  ).run(row)
}

/**
 * An account as 0001 wrote it. Raw SQL for the same reason as `insertLegacyCard`: the repository
 * writes today's columns, and 0005 gave `accounts` two that a first-migration table does not have.
 */
function insertLegacyAccount(db: Db, account: ReturnType<typeof makeAccount>): void {
  db.prepare(
    `INSERT INTO accounts (id, name, account_type, broker, currency, opened_on,
                           initial_balance_minor, created_at, updated_at)
     VALUES (@id, @name, @account_type, @broker, @currency, @opened_on,
             @initial_balance_minor, @created_at, @updated_at)`,
  ).run(account)
}

describe('the real migrations, applied to a journal that already exists', () => {
  let legacy: Db
  let seeded: { account: string; card: Card; images: string[] }

  beforeEach(() => {
    // A migrations directory holding only the first file, so the database lands on the schema
    // every existing journal was written under.
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    const first = all[0]!
    fs.copyFileSync(path.join(MIGRATIONS_DIR, first), path.join(scratch, first))

    legacy = openDb(path.join(temp.dataRoot, 'legacy.db'))
    expect(migrateDeliberately(legacy, scratch)).toEqual([first])

    const account = makeAccount()
    insertLegacyAccount(legacy, account)
    const card = makeCard(account.id, { kind: 'TRADE', timeframe: 'M5' })
    insertLegacyCard(legacy, card)

    // `card_images` has never changed shape, so its repository still fits the old table — written as a restore writes it,
    // since the old schema has no history (0037) to append to.
    const images = [
      createCardImage(legacy, makeImage(card.id, { sort_index: 0 }), AS_RECORDED).id,
      createCardImage(legacy, makeImage(card.id, { sort_index: 1 }), AS_RECORDED).id,
    ]

    seeded = { account: account.id, card, images }
  })

  afterEach(() => {
    legacy.close()
  })

  it('applies everything after the first, and keeps both screenshots', () => {
    const applied = migrateDeliberately(legacy, MIGRATIONS_DIR)
    expect(applied.length).toBeGreaterThan(0)
    expect(applied).not.toContain('0001_init.sql')

    const surviving = legacy
      .prepare('SELECT id FROM card_images ORDER BY sort_index')
      .all()
      .map((row) => (row as { id: string }).id)

    expect(surviving).toEqual(seeded.images)
  })

  /**
   * Every column, by value. A positional `INSERT … SELECT` that put `body` where `occurred_at`
   * belongs would still leave the right *number* of rows — and a count assertion would pass.
   */
  it('copies every existing column across unchanged', () => {
    migrateDeliberately(legacy, MIGRATIONS_DIR)

    // `makeCard` already nulls every column the rebuild introduced, which is precisely the claim:
    // a row written before them reads back afterwards as itself, plus nulls.
    expect(getCard(legacy, seeded.card.id)).toEqual(seeded.card)
  })

  it('leaves the images pointing at the card they always pointed at', () => {
    migrateDeliberately(legacy, MIGRATIONS_DIR)

    const owners = legacy
      .prepare('SELECT DISTINCT card_id FROM card_images')
      .all()
      .map((row) => (row as { card_id: string }).card_id)

    expect(owners).toEqual([seeded.card.id])
    expect(legacy.pragma('foreign_key_check')).toEqual([])
  })

  /** The cascade still works afterwards, on a table that has been rebuilt with rows in it. */
  it('leaves the account cascade intact', () => {
    migrateDeliberately(legacy, MIGRATIONS_DIR)

    legacy.prepare('DELETE FROM accounts WHERE id = ?').run(seeded.account)

    const images = legacy.prepare('SELECT COUNT(*) AS n FROM card_images').get() as { n: number }
    const cards = legacy.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }
    expect(images.n).toBe(0)
    expect(cards.n).toBe(0)
  })
})

describe('the runner turning foreign keys off around a migration', () => {
  /**
   * **Turning enforcement off is what makes `foreign_key_check` mandatory.**
   *
   * With the pragma off, a migration can create orphans freely and SQLite will not object — so the
   * check inside the transaction is the only thing that catches one while a rollback is still
   * possible. Without it, the defence against the cascade would have bought a worse failure than
   * the one it prevents.
   */
  it('refuses a migration that would leave an orphan, and applies nothing', () => {
    const { cardId } = seedJournal()

    writeMigration(
      '9002_orphan.sql',
      `DELETE FROM cards WHERE id = '${cardId}';
       CREATE TABLE marker (id INTEGER PRIMARY KEY);`,
    )

    expect(() => migrateDeliberately(temp.db, scratch)).toThrow(/foreign key/i)

    // Nothing applied: the card is back, its images are back, and the marker table never existed.
    expect(countImages()).toBe(2)
    const cards = (temp.db.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }).n
    expect(cards).toBe(1)

    const marker = temp.db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'marker'`)
      .get()
    expect(marker).toBeUndefined()

    const recorded = temp.db
      .prepare('SELECT version FROM schema_migrations ORDER BY version')
      .all()
      .map((row) => (row as { version: string }).version)
    expect(recorded).toEqual(migrationVersions())
  })

  /**
   * Enforcement comes back on, **including when the migration threw**.
   *
   * This is the seam that can fail silently: a runner that left foreign keys off after an error
   * would hand the rest of the process a connection on which every `ON DELETE CASCADE` in the DDL
   * is decoration — and nothing anywhere would say so (ARCHITECTURE.md §7).
   */
  it('restores foreign keys afterwards, on both paths', () => {
    seedJournal()

    writeMigration('9002_stub_rebuild.sql', REBUILD_CARDS)
    migrateDeliberately(temp.db, scratch)
    expect(temp.db.pragma('foreign_keys', { simple: true })).toBe(1)

    fs.rmSync(path.join(scratch, '9002_stub_rebuild.sql'))
    writeMigration('9003_broken.sql', 'SELECT this is not valid sql;')
    expect(() => migrateDeliberately(temp.db, scratch)).toThrow()
    expect(temp.db.pragma('foreign_keys', { simple: true })).toBe(1)
  })

  /**
   * And the cascade still works after all that — the pragma was restored *in effect*, not merely
   * set. A test that asked `PRAGMA foreign_keys` alone would pass against a connection where it
   * had been turned off and on inside a transaction, which SQLite ignores.
   */
  it('leaves cascades working, proven by one', () => {
    seedJournal()
    writeMigration('9002_stub_rebuild.sql', REBUILD_CARDS)
    migrateDeliberately(temp.db, scratch)

    temp.db.prepare('DELETE FROM accounts').run()
    expect(countImages()).toBe(0)
    const cards = (temp.db.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }).n
    expect(cards).toBe(0)
  })
})
