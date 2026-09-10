import fs from 'node:fs'

import { serve } from '@hono/node-server'

import { openDb } from './db/connection.ts'
import { migrate } from './db/migrate.ts'
import { DB_FILE, MEDIA_ROOT } from './db/paths.ts'
import { createApp } from './http/app.ts'

/**
 * The server. Local only — it binds to loopback and there is no auth, because there is one user
 * on one machine and no network (D-001).
 *
 * Migrations run at startup: the database file is the app's own, nobody else writes to it, and a
 * schema that is one version behind the code is the failure this prevents.
 */
const PORT = Number(process.env.PORT ?? 8787)

fs.mkdirSync(MEDIA_ROOT, { recursive: true })

const db = openDb(DB_FILE)
const applied = migrate(db)
if (applied.length > 0) {
  console.log(`migrated: ${applied.join(', ')}`)
}

const app = createApp({ db, mediaRoot: MEDIA_ROOT })

serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, (info) => {
  console.log(`hamrah-journal api on http://127.0.0.1:${String(info.port)}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    db.close()
    process.exit(0)
  })
}
