import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { openDb, type Db } from '../db/connection.ts'
import { migrate } from '../db/migrate.ts'

export interface TempDb {
  db: Db
  /** A real directory. Integration tests write real files into it and count them after. */
  mediaRoot: string
  /**
   * The temp equivalent of `DATA_ROOT`, with `media/` and `backups/` under it exactly as
   * production has them. Kept here rather than recomputed in each test so that a change to the
   * data layout is made in one place, and so `/api/health` can be asserted against a real value.
   */
  dataRoot: string
  backupsRoot: string
  dbFile: string
  cleanup: () => void
}

/**
 * A real SQLite file and a real media directory, thrown away afterwards.
 *
 * Integration tests run against these rather than a mock, because the things worth testing
 * here — cascades, CHECK constraints, orphaned files — are precisely the behaviours a mock
 * would have to fake, and would therefore never catch.
 */
export function makeTempDb(): TempDb {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-test-'))
  const dbFile = path.join(root, 'test.db')
  const mediaRoot = path.join(root, 'media')
  fs.mkdirSync(mediaRoot, { recursive: true })

  const db = openDb(dbFile)
  migrate(db)

  return {
    db,
    mediaRoot,
    dataRoot: root,
    backupsRoot: path.join(root, 'backups'),
    dbFile,
    cleanup: () => {
      db.close()
      fs.rmSync(root, { recursive: true, force: true })
    },
  }
}

/** Every file under a directory, as paths relative to it. Used to prove there are no orphans. */
export function listFilesRecursively(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort()
}
