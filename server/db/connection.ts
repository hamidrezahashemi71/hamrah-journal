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
export function openDb(file: string): Db {
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('synchronous = NORMAL')
  return db
}
