import { describe, expect, it } from 'vitest'

import { openDb } from '../../server/db/connection.ts'
import { migrate } from '../../server/db/migrate.ts'
import { MANIFESTS } from './registry.ts'

/**
 * **Every table of the schema is exactly one area's** (MOD-1, D-1057). The manifests' `tables` are a partition: a new
 * migration's table is red here until a manifest owns it, and a table that went is red until its manifest lets it go.
 * `schema_migrations` is the schema's own record — core, no area's.
 */
describe('the tables the manifests own', () => {
  it('are the migrated schema’s tables, each in one manifest', () => {
    const db = openDb(':memory:')
    try {
      migrate(db)
      const schema = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations'").all() as { name: string }[]).map((row) => row.name)
      const owned = MANIFESTS.flatMap((one) => one.tables)
      expect(owned.length, 'a table owned twice').toBe(new Set(owned).size)
      expect([...owned].sort()).toEqual([...schema].sort())
    } finally {
      db.close()
    }
  })
})
