import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { migrate } from './migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

describe('the connection factory', () => {
  /**
   * The single most important pragma in this codebase. It is OFF by default in SQLite and it
   * is per connection, so every `ON DELETE CASCADE` in the DDL is only real if this is on.
   */
  it('has foreign keys ON — every cascade depends on it', () => {
    expect(temp.db.pragma('foreign_keys', { simple: true })).toBe(1)
  })

  it('is in WAL mode, so a hard kill mid-write does not corrupt the file', () => {
    expect(temp.db.pragma('journal_mode', { simple: true })).toBe('wal')
  })
})

describe('migrations', () => {
  it('created all three tables and no others', () => {
    const tables = temp.db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`)
      .all()
      .map((row) => (row as { name: string }).name)
      .filter((name) => !name.startsWith('sqlite_'))

    expect(tables).toEqual(['accounts', 'card_images', 'cards', 'schema_migrations'])
  })

  it('created the two indexes the month and day views read through', () => {
    const indexes = temp.db
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'`)
      .all()
      .map((row) => (row as { name: string }).name)
      .sort()

    expect(indexes).toEqual(['idx_cards_account_day', 'idx_images_card'])
  })

  /** SPEC.md §6, integration test 5. */
  it('is a no-op when re-run', () => {
    const secondRun = migrate(temp.db)
    expect(secondRun).toEqual([])

    const versions = temp.db
      .prepare('SELECT version FROM schema_migrations ORDER BY version')
      .all()
      .map((row) => (row as { version: string }).version)

    expect(versions).toEqual(['0001_init.sql'])
  })

  it('records what it applied, so a later file is recognised as pending', () => {
    const rows = temp.db.prepare('SELECT version, applied_at FROM schema_migrations').all()
    expect(rows).toHaveLength(1)
    expect((rows[0] as { applied_at: string }).applied_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })
})
