import Database from 'better-sqlite3'

/** The handle every layer below `http` passes around. */
export type Db = Database.Database

/**
 * The ONE way to open the database. Nothing else may construct a connection.
 *
 * `foreign_keys` is **off by default in SQLite and is per connection**. If it were set in some
 * init file and a second connection opened anywhere else, every cascade would silently stop
 * working on that connection and the orphans would not surface until the data was already
 * wrong. Putting it in the single factory everyone must go through is what makes
 * `ON DELETE CASCADE` in the DDL an actual guarantee rather than a decoration.
 *
 *   journal_mode = WAL   survives a hard kill mid-write
 *   synchronous  = NORMAL  the right durability trade for one local user
 */
export interface OpenOptions {
  /**
   * Open without the ability to write, for reading a copy rather than the journal — a pre-migration
   * image, checked before the migration it protects is allowed to run (`pre-migration-image.ts`).
   *
   * **`journal_mode` is skipped, and only then**: setting it is itself a write, so issuing it would fail
   * on a connection that cannot write. The other two pragmas are per-connection settings that a reader
   * is entitled to, and `foreign_keys` stays on so a read of a copy sees the same schema the journal does.
   *
   * Reading a WAL database this way needs its `-shm` beside it, which is exactly why the image copies all
   * three files; without one, this throws and the migration is refused rather than run unprotected.
   */
  readonly readonly?: boolean
}

export function openDb(file: string, options: OpenOptions = {}): Db {
  const db = new Database(file, options.readonly === true ? { readonly: true } : undefined)
  if (options.readonly !== true) db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('synchronous = NORMAL')
  return db
}
