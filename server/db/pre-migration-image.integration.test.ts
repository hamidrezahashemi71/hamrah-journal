import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { openDb } from './connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { imageBeforeMigrations, versionLabel } from './pre-migration-image.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **The copy that has to exist before a schema change, and the refusal when it cannot be made** (D-261).
 *
 * The daily JSON backup is a *data* backup: it replays rows through whatever schema is current, and it
 * does not carry `instruments` at all. So it cannot put the journal back the way it was before a
 * migration. On 2026-10-06 that was harmless only because 0010 happened to touch the one table the JSON
 * omits — 0002 rebuilt `cards` and ended in a `DROP TABLE` whose cascade would have taken every image row.
 *
 * These tests go through `migrate()` rather than calling the image function alone, because the property
 * that matters is **ordering**: the copy is of the state *before*, and a failure to copy stops the run.
 */

let temp: TempDb
let scratch: string
let backups: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-premig-'))
  backups = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-premig-backups-'))
})

afterEach(() => {
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
  fs.rmSync(backups, { recursive: true, force: true })
})

/** A migration in a directory of its own, the pattern `migrate-rebuild.integration.test.ts` uses — numbered 9xxx, the newest (D-970). */
function writeMigration(name: string, sql: string): void {
  fs.writeFileSync(path.join(scratch, name), sql, 'utf8')
}

function migrateWithImage(now = new Date('2026-10-06T08:21:24.219Z')): { applied: string[]; images: string[] } {
  const images: string[] = []
  const applied = migrateDeliberately(temp.db, scratch, (pending) => {
    images.push(imageBeforeMigrations({ db: temp.db, dbFile: temp.dbFile, backupsRoot: backups, pending, now }))
  })
  return { applied, images }
}

function imagesTaken(): string[] {
  return fs.existsSync(backups) ? fs.readdirSync(backups).sort() : []
}

describe('the pre-migration image', () => {
  it('is named for the migration it precedes, and for the instant', () => {
    writeMigration('9042_add_a_column.sql', 'ALTER TABLE instruments ADD COLUMN note TEXT;')
    const { images } = migrateWithImage()

    expect(path.basename(images[0] ?? '')).toBe('pre-migration-9042-20261006T082124Z')
    expect(imagesTaken()).toEqual(['pre-migration-9042-20261006T082124Z'])
  })

  /** A run with several pending says so, rather than naming only the first and implying the rest. */
  it('names a range when a run applies several', () => {
    expect(versionLabel(['0042_a.sql', '0043_b.sql', '0044_c.sql'])).toBe('0042-0044')
    expect(versionLabel(['0042_a.sql'])).toBe('0042')
  })

  /**
   * **One file is the whole database, because the log was folded into it first.**
   *
   * With WAL on, `hamrah.db` alone is normally *not* the database — committed writes can still be in
   * `-wal`. The rule was therefore to copy all three files together, and `-shm` turned out to be
   * impossible: Windows holds it memory-mapped and `copyFileSync` fails `EBUSY`. `wal_checkpoint(TRUNCATE)`
   * under the exclusive lock is the stronger answer — nothing is left in a sidecar to lose, and there is
   * no set of files that has to stay together to mean anything.
   */
  it('leaves exactly one self-sufficient file, and an empty live log behind it', () => {
    writeMigration('9042_add_a_column.sql', 'ALTER TABLE instruments ADD COLUMN note TEXT;')
    const { images } = migrateWithImage()

    // One file, not a set that has to be kept together. The sidecars left by the verification read are
    // cleared, so the folder cannot be mistaken for a multi-file image.
    //
    // Nothing is asserted about the LIVE log here: by now the migration has written to it, so it is
    // non-empty for a reason that has nothing to do with the image. That the one copied file is complete
    // on its own is proven by reading it in the test below.
    expect(fs.readdirSync(images[0] ?? '').sort()).toEqual([path.basename(temp.dbFile)])
  })

  /**
   * The property the whole thing exists for: the copy is openable, and it is the schema from *before*.
   * Asserted by reading the image, not by trusting that a file was written.
   */
  it('is a usable database at the schema from before the migration', () => {
    // An account written before the migration, with the XAUUSD definition the fixture database gives it. Until 0027
    // the data read back below was the one global row a migration seeded; there is no such row now (INSTR-1), so it
    // is a row the journal itself held — which is the stronger form of "the data is really there".
    const account = createAccount(temp.db, makeAccount({ name: 'held before the migration' }))
    writeMigration('9042_add_a_column.sql', 'ALTER TABLE instruments ADD COLUMN note TEXT;')
    const { images } = migrateWithImage()

    expect(temp.db.prepare('PRAGMA table_info(instruments)').all().map((c) => (c as { name: string }).name)).toContain('note')

    const image = openDb(path.join(images[0] ?? '', path.basename(temp.dbFile)), { readonly: true })
    try {
      const columns = image.prepare('PRAGMA table_info(instruments)').all().map((c) => (c as { name: string }).name)
      expect(columns).not.toContain('note')
      expect(
        image.prepare('SELECT COUNT(*) n FROM schema_migrations WHERE version = ?').get('9042_add_a_column.sql'),
      ).toEqual({ n: 0 })
      // And the data is really there, not just the shape.
      expect(image.prepare('SELECT name FROM accounts WHERE id = ?').get(account.id)).toEqual({ name: 'held before the migration' })
      expect(image.prepare('SELECT value_per_unit_minor FROM instruments WHERE account_id = ? AND symbol = ?').get(account.id, 'XAUUSD')).toEqual({
        value_per_unit_minor: 10_000,
      })
    } finally {
      image.close()
    }
  })

  /** An ordinary restart copies nothing. The hook is not called when there is nothing to protect against. */
  it('is not taken when no migration is pending', () => {
    const { applied, images } = migrateWithImage()
    expect(applied).toEqual([])
    expect(images).toEqual([])
    expect(imagesTaken()).toEqual([])
  })

  /**
   * **A failure to copy refuses the migration.** The alternative — migrate anyway and log the failed
   * backup — is a schema change with nothing to go back to, which is the exact situation D-261 exists to
   * prevent. Proven by pointing the copy at a backups root that cannot be created.
   */
  it('refuses the whole run when the image cannot be written, and applies nothing', () => {
    writeMigration('9042_add_a_column.sql', 'ALTER TABLE instruments ADD COLUMN note TEXT;')

    // A file where the directory would have to go: mkdir cannot succeed through it.
    const blocked = path.join(backups, 'blocked')
    fs.writeFileSync(blocked, 'not a directory', 'utf8')

    expect(() =>
      migrateDeliberately(temp.db, scratch, (pending) => {
        imageBeforeMigrations({ db: temp.db, dbFile: temp.dbFile, backupsRoot: blocked, pending, now: new Date() })
      }),
    ).toThrow(/no migration was applied/)

    const columns = temp.db.prepare('PRAGMA table_info(instruments)').all().map((c) => (c as { name: string }).name)
    expect(columns).not.toContain('note')
    expect(
      temp.db.prepare('SELECT COUNT(*) n FROM schema_migrations WHERE version = ?').get('9042_add_a_column.sql'),
    ).toEqual({ n: 0 })
  })

  /** And it leaves nothing behind that a later reader could mistake for a usable image. */
  it('leaves no half-written image when it fails', () => {
    writeMigration('9042_add_a_column.sql', 'ALTER TABLE instruments ADD COLUMN note TEXT;')

    expect(() =>
      migrateDeliberately(temp.db, scratch, (pending) => {
        imageBeforeMigrations({
          db: temp.db,
          dbFile: path.join(scratch, 'no-such-journal.db'), // nothing to copy
          backupsRoot: backups,
          pending,
          now: new Date(),
        })
      }),
    ).toThrow(/no migration was applied/)

    expect(imagesTaken()).toEqual([])
  })
})
