import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { serve } from '@hono/node-server'

import { createDailyBackup } from './backup/daily.ts'
import { openDb } from './db/connection.ts'
import { migrate, MIGRATIONS_DIR } from './db/migrate.ts'
import { imageBeforeMigrations } from './db/pre-migration-image.ts'
import { BACKUPS_ROOT, DATA_ROOT, DB_FILE, DEFAULT_DATA_ROOT, MEDIA_ROOT } from './db/paths.ts'
import { createApp } from './http/app.ts'
import { API_PREFIXES, assertClientBuilt, serveClient } from './http/client.ts'
import { mountTerminal } from './http/terminal.ts'
import { createTerminalSource, DEFAULT_CONNECTOR_URL } from './terminal/connector.ts'

/**
 * The server. Local only — it binds to loopback and there is no auth, because there is one user
 * on one machine and no network (D-001).
 *
 * Migrations run at startup: the database file is the app's own, nobody else writes to it, and a
 * schema that is one version behind the code is the failure this prevents.
 */
const PORT = Number(process.env.PORT ?? 8787)

/**
 * **`--client <dir>`: serve the built app from this process too** (13c) — what `pnpm start` passes, and
 * what the logon script runs (`scripts/README.md`). Without it this is the development API, and Vite
 * serves the app. A relative folder is taken from the repository root, so the script works from anywhere.
 *
 * Checked before the database is opened: a missing build is refused by name rather than answered with a
 * blank 404 at the address the installed app opens.
 */
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))
const { values: flags } = parseArgs({ options: { client: { type: 'string' } } })
const CLIENT_ROOT = flags.client === undefined ? null : path.resolve(REPO_ROOT, flags.client)
if (CLIENT_ROOT !== null) assertClientBuilt(CLIENT_ROOT)

const CLIENT_URL =
  CLIENT_ROOT === null ? (process.env.CLIENT_URL ?? 'http://127.0.0.1:5173') : `http://127.0.0.1:${String(PORT)}`

fs.mkdirSync(MEDIA_ROOT, { recursive: true })

const db = openDb(DB_FILE)

/**
 * **Nothing migrates this journal without a full copy of it taken first** (D-261).
 *
 * Here rather than inside `migrate()` so a temp database in a test copies nothing: `makeTempDb` has no
 * data to lose and 500 integration tests should not each write an image. Every real journal goes through
 * this one call, because `main.ts` is the only thing that opens `DB_FILE`.
 */
const applied = migrate(db, MIGRATIONS_DIR, (pending) => {
  fs.mkdirSync(BACKUPS_ROOT, { recursive: true })
  const image = imageBeforeMigrations({ db, dbFile: DB_FILE, backupsRoot: BACKUPS_ROOT, pending, now: new Date() })
  console.log(`pre-migration image: ${image}`)
})
if (applied.length > 0) {
  console.log(`migrated: ${applied.join(', ')}`)
}

const app = createApp({
  db,
  mediaRoot: MEDIA_ROOT,
  dataRoot: DATA_ROOT,
  backupsRoot: BACKUPS_ROOT,
  // The first successful write of each day backs the journal up (D-212). No timer: nothing runs until he writes.
  dailyBackup: createDailyBackup({ db, backupsRoot: BACKUPS_ROOT, mediaRoot: MEDIA_ROOT, now: () => new Date() }),
})

/**
 * **The MetaTrader connector — optional, always** (day 16, D-241). Nothing here contacts it: the source is only
 * read when `GET /api/terminal` is asked, and it is mounted here rather than inside `createApp`, so no other route
 * can reach it. `HAMRAH_CONNECTOR_URL` points it elsewhere — the e2e run points it at a port nothing serves.
 */
const CONNECTOR_URL = process.env.HAMRAH_CONNECTOR_URL?.trim() || DEFAULT_CONNECTOR_URL
mountTerminal(app, createTerminalSource(CONNECTOR_URL), db)

if (CLIENT_ROOT !== null) serveClient(app, CLIENT_ROOT)

/**
 * In development this port serves the API and the stored screenshots — the app itself is served by
 * Vite on another port. Anyone who lands here has almost certainly followed the URL printed below, so
 * say where to go rather than returning a bare 404 that looks like the app is broken.
 */
const SERVED = [...API_PREFIXES]

app.notFound((c) =>
  SERVED.some((prefix) => c.req.path.startsWith(prefix)) || CLIENT_ROOT !== null
    ? c.json({ error: 'not found' }, 404)
    : c.text(
        `This is the hamrah-journal API. It only serves ${SERVED.join(' and ')}.

The app is at ${CLIENT_URL}
`,
        404,
      ),
)

const server = serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, (info) => {
  // Say plainly which of the two URLs is the one to open. Printing only the API's address
  // invites exactly the wrong click, and the 404 that follows looks like a broken app.
  console.log(`  app  ${CLIENT_URL}   <- open this`)
  if (CLIENT_ROOT === null) {
    console.log(`  api  http://127.0.0.1:${String(info.port)}   (serves ${SERVED.join(' and ')})`)
  } else {
    console.log(`  built client from ${CLIENT_ROOT}   (no watch: rebuild and restart to update)`)
  }

  // Which journal this is writing to.
  //
  // `HAMRAH_DATA_ROOT` exists for the Playwright run (D-055), and the failure it introduces runs
  // the other way: a shell with that variable left set from a debugging session would send a
  // normal `pnpm dev` to a scratch database, and every entry written that day would go somewhere
  // he never looks — silently, because a journal with no cards in it is indistinguishable from a
  // new one. One printed line is the whole mitigation.
  console.log(`  data ${DATA_ROOT}${DATA_ROOT === DEFAULT_DATA_ROOT ? '' : '   <- HAMRAH_DATA_ROOT is set'}`)
  console.log(`  mt5  ${CONNECTOR_URL}   (optional; read only when the MetaTrader page asks)`)
})

/**
 * **Refuse to be silently replaced.**
 *
 * Without this, a port already in use was a quiet failure: this process gave up, `concurrently`
 * kept Vite running, and Vite's `/api` proxy went to whatever *did* hold the port — which on day 9
 * was a stale `node --watch server/main.ts` from an earlier session, still pointed at the real
 * `data/`. The e2e suite then wrote 71 accounts into the actual journal while every spec passed,
 * because a perfectly working server was answering; it was just the wrong one.
 *
 * That is the same class of bug as D-059, in the other direction: there, the data root was wrong
 * and invisible; here, the *server* is wrong and invisible. Both are answered the same way — say
 * which one you are, loudly, and refuse to guess.
 */
server.on('error', (cause: NodeJS.ErrnoException) => {
  if (cause.code !== 'EADDRINUSE') throw cause

  console.error(`
  Port ${String(PORT)} is already in use, so this server did NOT start.

  Something else is answering on it — almost certainly the journal server started at logon
  (stop it with: powershell -File scripts/install-startup.ps1 -Stop), or a 'pnpm dev' left running
  from an earlier session, writing to whatever data root IT was started with. Stop that one first.

  Refusing to continue rather than letting the other process answer in this one's place.
`)
  process.exit(1)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    db.close()
    process.exit(0)
  })
}
