import fs from 'node:fs'

import { openDb } from './connection.ts'
import { migrate } from './migrate.ts'
import { DB_FILE, MEDIA_ROOT } from './paths.ts'

/**
 * `pnpm db:reset` — drop the local database and re-migrate. DEV ONLY: this destroys data.
 *
 * The media files go with it. Keeping them while dropping their rows would leave exactly the
 * orphans the rest of this layer works to prevent, and a reset that leaves the disk dirty is
 * not a reset.
 */
for (const file of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) {
  fs.rmSync(file, { force: true })
}
fs.rmSync(MEDIA_ROOT, { recursive: true, force: true })
fs.mkdirSync(MEDIA_ROOT, { recursive: true })

const db = openDb(DB_FILE)
const applied = migrate(db)
db.close()

console.log(`db:reset — dropped ${DB_FILE}`)
console.log(`db:reset — applied ${String(applied.length)} migration(s): ${applied.join(', ')}`)
console.log(`db:reset — cleared ${MEDIA_ROOT}`)
