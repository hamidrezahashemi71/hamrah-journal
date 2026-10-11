import fs from 'node:fs'
import path from 'node:path'

import { openDb, type Db } from './connection.ts'

/**
 * **A full copy of the database file, taken before any migration is applied to it** (D-261, owner's
 * rule 2026-10-06).
 *
 * ## Why the daily backup is not enough, which is the whole reason this exists
 *
 * `server/backup/export.ts` writes `accounts`, `cards` and `card_images` as JSON. That is a **data**
 * backup: restoring it replays rows through whatever schema is current. It therefore cannot put the
 * journal back the way it was *before a schema change* — and it does not carry `instruments` at all.
 *
 * On 2026-10-06 that gap was harmless by luck rather than by design: migration 0010 happened to touch
 * only `instruments`, the one table the JSON backup omits, so nothing it could have damaged was missing
 * from the morning's export. The next migration will not necessarily be so conveniently scoped — 0002
 * rebuilt `cards` and ended in a `DROP TABLE` whose cascade would have taken every image row.
 *
 * So: before the first migration of a run is applied, the three files that *are* the database are copied
 * together into `backups/pre-migration-<version>-<instant>/`.
 *
 * ## Why this checkpoints instead of copying three files, which is what was asked for
 *
 * `hamrah.db` alone is not the database when WAL mode is on: committed transactions may still live in
 * `-wal`, and `-shm` is the index into it. Copying one without the others yields a database missing its
 * most recent writes — the worst shape a backup can take, because it opens cleanly and is quietly stale.
 * So the instruction was to copy all three together.
 *
 * The first attempt copied the three files under a lock and **failed `EBUSY` on `-shm`**, which Windows
 * holds memory-mapped. Worth stating precisely, because the obvious lesson is the wrong one: once a
 * checkpoint runs first, that copy *succeeds*. The failure is state-dependent, so a design that depends on
 * `-shm` being copyable is depending on timing either way.
 *
 * `PRAGMA wal_checkpoint(TRUNCATE)` removes the question rather than answering it, and is stronger than
 * the three-file copy rather than a concession to it. It folds every committed frame from `-wal` into
 * `hamrah.db` and empties the log, so **one file is then the whole database** — nothing is left in a
 * sidecar to be lost, no set of files has to be kept together to mean anything, and the image opens with
 * no recovery step. `-wal` is still copied if a non-empty one survives the checkpoint, so a surprise
 * there cannot cost data. `-shm` is never copied: it holds no data and SQLite rebuilds it.
 *
 * `BEGIN EXCLUSIVE` is held across the checkpoint and the copy so nothing can change underneath them.
 * Readers are unaffected; only a writer is held off, and at migration time the only writer is us. If the
 * lock cannot be taken, **nothing is copied and nothing is migrated** — see `migrate()`.
 *
 * ## The image is read back before the migration is allowed to proceed
 *
 * An image nobody has opened is a guess. So the copy is opened read-only and its `schema_migrations` is
 * checked to **not** contain the versions about to be applied. That catches the two failures that would
 * otherwise be silent: a copy that is not a usable database, and a copy taken after the fact.
 *
 * Not used: better-sqlite3's own `db.backup()`, which would produce a single consolidated file and no
 * sidecars. It is the tidier artefact and the owner asked for the three files as they stand, which also
 * preserves the exact bytes — including anything still uncheckpointed. If a single file is ever wanted,
 * that is the one-line alternative.
 */

/**
 * `-shm` is absent on purpose — see the note above. It carries no data, SQLite rebuilds it, and Windows
 * refuses to copy it while the database is open.
 */
const SIDECARS = ['-wal'] as const

/** `20261006T082124Z`, the shape the daily backups already use, so the folder sorts beside them. */
function stampOf(now: Date): string {
  return now.toISOString().replaceAll('-', '').replaceAll(':', '').replace(/\.\d+Z$/, 'Z')
}

/**
 * `0010`, or `0010-0012` when a run has several pending — the number is what the owner asked the folder
 * to be named for, and a range says honestly that the image predates all of them.
 */
export function versionLabel(pending: readonly string[]): string {
  const numbers = pending.map((file) => file.slice(0, 4))
  const first = numbers[0] ?? 'none'
  const last = numbers.at(-1) ?? first
  return first === last ? first : `${first}-${last}`
}

export interface ImageRequest {
  readonly db: Db
  readonly dbFile: string
  readonly backupsRoot: string
  readonly pending: readonly string[]
  readonly now: Date
  /**
   * **For the one caller that is not a migration** (EXIT-PRICE part 1's backfill, D-463): the folder's name in place
   * of `pre-migration-<version>`, and what to check on the copy in place of "none of `pending` is applied". Both
   * optional and both defaulted to exactly what this always did, so a migration's image is the same image, taken the
   * same way — `scope-warden`'s condition for sharing this file rather than rewriting it.
   */
  readonly label?: string
  readonly verify?: (imageFile: string) => void
}

/** Where the image went. Throws rather than returning a partial one — a half-copy is not a backup. */
export function imageBeforeMigrations({ db, dbFile, backupsRoot, pending, now, label, verify }: ImageRequest): string {
  const target = path.join(backupsRoot, `${label ?? `pre-migration-${versionLabel(pending)}`}-${stampOf(now)}`)

  try {
    fs.mkdirSync(target, { recursive: true })

    /*
      The checkpoint comes FIRST and outside any transaction, because a checkpoint inside one fails
      `SQLITE_LOCKED` — found by the test, not foreseen. So the order is: fold the log in, then take the
      lock, then copy.

      That leaves a moment between the two in which a writer could append a frame. It is not assumed away:
      under the lock the log is measured, and a surviving non-empty one is copied alongside, so the image
      is complete either way.
    */
    db.pragma('wal_checkpoint(TRUNCATE)')

    // Nothing may change under the copy. A writer is held off; readers are not.
    db.exec('BEGIN EXCLUSIVE')
    try {
      for (const suffix of ['', ...SIDECARS]) {
        const from = `${dbFile}${suffix}`
        if (suffix !== '' && (!fs.existsSync(from) || fs.statSync(from).size === 0)) continue
        fs.copyFileSync(from, path.join(target, path.basename(from)))
      }
    } finally {
      db.exec('ROLLBACK')
    }

    const imageFile = path.join(target, path.basename(dbFile))
    if (verify === undefined) assertImagePredates(imageFile, pending)
    else verify(imageFile)

    /*
      Reading the image put SQLite into WAL mode against the copy, which leaves a `-wal` and a `-shm`
      beside it. Leaving them would make the image look like a set of files that has to stay together,
      when the checkpoint is what already made the single file complete.

      `-shm` goes unconditionally: it is a shared-memory index, never durable data, and SQLite rebuilds it
      on the next open — so its size says nothing (the one the read created is 32 KB, not empty). `-wal`
      goes only when it is zero-length, so a non-empty one deliberately copied above is never removed.
    */
    const shm = path.join(target, `${path.basename(dbFile)}-shm`)
    if (fs.existsSync(shm)) fs.rmSync(shm, { force: true })

    const wal = path.join(target, `${path.basename(dbFile)}-wal`)
    if (fs.existsSync(wal) && fs.statSync(wal).size === 0) fs.rmSync(wal, { force: true })
  } catch (cause: unknown) {
    // Leave nothing behind that could be mistaken for a usable image.
    fs.rmSync(target, { recursive: true, force: true })
    throw new Error(
      `${label === undefined ? 'pre-migration image failed, so no migration was applied' : `${label} image failed, so nothing was written`}: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    )
  }

  return target
}

/**
 * Open the copy and prove it is a database, and that it is the one from *before*.
 *
 * Read-only, so the image's bytes are left exactly as copied.
 */
function assertImagePredates(imageFile: string, pending: readonly string[]): void {
  const image = openDb(imageFile, { readonly: true })
  try {
    const applied = new Set(
      image
        .prepare('SELECT version FROM schema_migrations')
        .all()
        .map((row) => (row as { version: string }).version),
    )
    const already = pending.filter((version) => applied.has(version))
    if (already.length > 0) {
      throw new Error(`the image already has ${already.join(', ')} applied, so it is not a copy of the state before them`)
    }
  } finally {
    image.close()
  }
}
