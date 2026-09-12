import fs from 'node:fs'

import { serve } from '@hono/node-server'

import { openDb } from './db/connection.ts'
import { migrate } from './db/migrate.ts'
import { DATA_ROOT, DB_FILE, MEDIA_ROOT } from './db/paths.ts'
import { createApp } from './http/app.ts'

/**
 * The server. Local only — it binds to loopback and there is no auth, because there is one user
 * on one machine and no network (D-001).
 *
 * Migrations run at startup: the database file is the app's own, nobody else writes to it, and a
 * schema that is one version behind the code is the failure this prevents.
 */
const PORT = Number(process.env.PORT ?? 8787)
const CLIENT_URL = process.env.CLIENT_URL ?? 'http://127.0.0.1:5173'

fs.mkdirSync(MEDIA_ROOT, { recursive: true })

const db = openDb(DB_FILE)
const applied = migrate(db)
if (applied.length > 0) {
  console.log(`migrated: ${applied.join(', ')}`)
}

const app = createApp({ db, mediaRoot: MEDIA_ROOT })

/**
 * This port serves the API and the stored screenshots — the app itself is served by Vite on
 * another port. Anyone who lands here has almost certainly followed the URL printed below, so say
 * where to go rather than returning a bare 404 that looks like the app is broken.
 */
const SERVED = ['/api', '/media']

app.notFound((c) =>
  SERVED.some((prefix) => c.req.path.startsWith(prefix))
    ? c.json({ error: 'not found' }, 404)
    : c.text(
        `This is the hamrah-journal API. It only serves ${SERVED.join(' and ')}.

The app is at ${CLIENT_URL}
`,
        404,
      ),
)

serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, (info) => {
  // Say plainly which of the two URLs is the one to open. Printing only the API's address
  // invites exactly the wrong click, and the 404 that follows looks like a broken app.
  console.log(`  app  ${CLIENT_URL}   <- open this`)
  console.log(`  api  http://127.0.0.1:${String(info.port)}   (serves ${SERVED.join(' and ')})`)

  // Which journal this is writing to.
  //
  // `HAMRAH_DATA_ROOT` exists for the Playwright run (D-055), and the failure it introduces runs
  // the other way: a shell with that variable left set from a debugging session would send a
  // normal `pnpm dev` to a scratch database, and every entry written that day would go somewhere
  // he never looks — silently, because a journal with no cards in it is indistinguishable from a
  // new one. One printed line is the whole mitigation.
  console.log(`  data ${DATA_ROOT}${process.env.HAMRAH_DATA_ROOT === undefined ? '' : '   <- HAMRAH_DATA_ROOT is set'}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    db.close()
    process.exit(0)
  })
}
