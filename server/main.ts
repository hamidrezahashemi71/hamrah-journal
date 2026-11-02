import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { serve } from '@hono/node-server'

import { createDailyBackup } from './backup/daily.ts'
import { openDb } from './db/connection.ts'
import { migrate, MIGRATIONS_DIR } from './db/migrate.ts'
import { MigrationRefused } from './db/migrate-policy.ts'
import { imageBeforeMigrations } from './db/pre-migration-image.ts'
import { BACKUPS_ROOT, DATA_ROOT, DB_FILE, DEFAULT_DATA_ROOT, EXPORT_ROOT, MEDIA_ROOT, SECRETS_ROOT } from './db/paths.ts'
import { readClientBuild, readGitCommit } from './build-id.ts'
import { createApp } from './http/app.ts'
import { API_PREFIXES, assertClientBuilt, serveClient } from './http/client.ts'
import { assertPortFree, JOURNAL_SERVER_PORT, PortTaken } from './http/listen.ts'
import { mountReview } from './http/review-mount.ts'
import { mountTerminal } from './http/terminal.ts'
import { createCalendarSource } from './live/calendar-source.ts'
import { mountLiveGuard } from './live/mount.ts'
import { createNotifyFiles, notifyFolder } from './live/notify-files.ts'
import { createBarsSource } from './terminal/bars-source.ts'
import { createQuoteSource } from './terminal/quote-source.ts'
import { createLiveSource } from './terminal/live-source.ts'
import { createTerminalSource, DEFAULT_CONNECTOR_URL } from './terminal/connector.ts'
import { createStopFileSource } from './terminal/stop-files.ts'
import { refuseOtherInstanceAccounts, startingInstance } from './sim/start.ts'
import { alertOutputsFor, mountInstanceSide } from './sim/instance-side.ts'

/**
 * The server. Local only — it binds to loopback and there is no auth, because there is one user
 * on one machine and no network (D-001).
 *
 * **A new database is migrated at startup; an existing journal is not.** The database file is the
 * app's own and nobody else writes to it, so creating one here costs nothing and a schema one version
 * behind its code is the failure that prevents. Upgrading an existing journal is a different act with a
 * different risk, and it belongs to a person: `pnpm db:migrate`, never a start. See
 * `db/migrate-policy.ts` for the morning that made the distinction necessary.
 */
const PORT = Number(process.env.PORT ?? JOURNAL_SERVER_PORT)
// His journal, or the simulator's (SIM-1, D-734): a SIM start that could reach his is refused here, before anything is opened.
const INSTANCE = startingInstance(process.env, PORT, DATA_ROOT)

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

/**
 * **Where the app is, said correctly even when Vite is not on 5173.**
 *
 * This was the literal `http://127.0.0.1:5173`, and a sharded e2e run made it false: shard 2's API
 * printed `app http://127.0.0.1:5173 <- open this` while its client was on 5174. Nobody follows that
 * URL during a test run, which is exactly why it is worth fixing — a banner that is wrong when it does
 * not matter is a banner nobody can trust when it does, and two of this project's worst days (D-039,
 * D-070) were spent on a harness that misreported what it was talking to.
 *
 * `HAMRAH_WEB_PORT` is the variable `vite.config.ts` reads for the same purpose, and
 * `client/app/dev-server.test.ts` asserts that the literal default here, there, and in
 * `server/dev/test-ports.ts` are all the same number.
 */
const WEB_PORT = process.env.HAMRAH_WEB_PORT ?? '5173'
const CLIENT_URL =
  CLIENT_ROOT === null
    ? (process.env.CLIENT_URL ?? `http://127.0.0.1:${WEB_PORT}`)
    : `http://127.0.0.1:${String(PORT)}`

/**
 * **The port is claimed before the journal is opened** (`http/listen.ts`).
 *
 * This used to be the other way round: migrations ran here and the bind happened ninety lines later, so
 * a server that could not have the port had *already* migrated whatever journal it was pointed at and
 * then exited 1. Pointed at `data/` — which `pnpm dev`, `pnpm start` and the logon script all are —
 * that is a schema change to his real data as a side effect of a port clash.
 *
 * The `EADDRINUSE` handler further down stays: between this probe closing its socket and `serve()`
 * opening one there is an instant, and that instant is why the handler is still the backstop. What the
 * probe buys is the ordering, and `migrate-policy.ts` is what makes the remaining instant harmless —
 * the only database it could migrate in that window is an empty one.
 */
try {
  await assertPortFree(PORT)
} catch (cause: unknown) {
  if (!(cause instanceof PortTaken)) throw cause
  console.error(cause.message)
  process.exit(1)
}

fs.mkdirSync(MEDIA_ROOT, { recursive: true })

const db = openDb(DB_FILE)

/**
 * **Nothing migrates this journal without a full copy of it taken first** (D-261).
 *
 * Here rather than inside `migrate()` so a temp database in a test copies nothing: `makeTempDb` has no
 * data to lose and 500 integration tests should not each write an image. Every real journal goes through
 * this one call, because `main.ts` is the only thing that opens `DB_FILE` to write (readers open it read-only, D-898).
 */
/**
 * **And a start never upgrades an existing journal** (`migrate-policy.ts`, D-290's correction).
 *
 * `deliberate` is not passed, so it is false: an empty database is created and migrated, and a journal
 * that is behind is refused by name with the command to type. Only `pnpm db:migrate` upgrades.
 */
let applied: readonly string[]
try {
  applied = migrate(db, MIGRATIONS_DIR, {
    beforeApply: (pending) => {
      fs.mkdirSync(BACKUPS_ROOT, { recursive: true })
      const image = imageBeforeMigrations({ db, dbFile: DB_FILE, backupsRoot: BACKUPS_ROOT, pending, now: new Date() })
      console.log(`pre-migration image: ${image}`)
    },
  })
} catch (cause: unknown) {
  if (!(cause instanceof MigrationRefused)) throw cause
  console.error(cause.message)
  db.close()
  process.exit(1)
}
if (applied.length > 0) {
  console.log(`migrated: ${applied.join(', ')}`)
}
refuseOtherInstanceAccounts(db, INSTANCE) // SIM-D7: neither journal opens on the other's accounts

// The first successful write of each day backs the journal up (D-212). No timer: nothing runs until something is written.
const dailyBackup = createDailyBackup({ db, backupsRoot: BACKUPS_ROOT, mediaRoot: MEDIA_ROOT, now: () => new Date() })

const IDENTITY = { commit: readGitCommit(REPO_ROOT), build: readClientBuild(CLIENT_ROOT) }
const app = createApp({
  db,
  mediaRoot: MEDIA_ROOT,
  dataRoot: DATA_ROOT,
  backupsRoot: BACKUPS_ROOT,
  dailyBackup,
  // Read now, once, so `/api/health` describes what THIS process loaded rather than the tree today (D-308).
  identity: IDENTITY,
  instance: INSTANCE,
})

/**
 * **The MetaTrader connector — optional, always** (day 16, D-241). Nothing here contacts it: the source is only
 * read when `GET /api/terminal` is asked, and it is mounted here rather than inside `createApp`, so no other route
 * can reach it. `HAMRAH_CONNECTOR_URL` points it elsewhere — the e2e run points it at a port nothing serves.
 */
const CONNECTOR_URL = process.env.HAMRAH_CONNECTOR_URL?.trim() || DEFAULT_CONNECTOR_URL
const terminal = createTerminalSource(CONNECTOR_URL)
const stopFiles = createStopFileSource(CONNECTOR_URL)
// The M1 bars a closed trade's excursion is read from (EXIT-PRICE part 2): asked for only after a sync or a recording wrote a close.
const bars = createBarsSource(CONNECTOR_URL)
// The last Bid and Ask of a symbol, for the calculator's line (PLAN-1): asked for only while that dialog is open. And one
// open position, for a #trade card's live lines (FIELD-1B): asked for only while he has pressed «قیمت لحظه‌ای» on it.
const instruments = mountTerminal(app, terminal, db, undefined, stopFiles, bars, createQuoteSource(CONNECTOR_URL), createLiveSource(CONNECTOR_URL))
// The simulator — in SIM its practice account, clock and page (D-741, D-735); in WORK its supervisor (SIM-3, D-750) — each imported only there.
const SIM = await mountInstanceSide(app, INSTANCE, { connectorUrl: CONNECTOR_URL, clientRoot: CLIENT_ROOT, db, terminal, secretsRoot: SECRETS_ROOT, dataRoot: DATA_ROOT, env: process.env, instruments })

// The live risk guard (5L-A, D-386): the one timer that reads MetaTrader; off under `HAMRAH_LIVE_GUARD=off`, as every test run sets.
// The same timer rings the #note reminders whenever the service runs, guard or no guard (FIELD-1C, D-588).
const newId = (): string => crypto.randomUUID()
// The recorder's news calendar (5L-D), one reader for the alerts, the news-day marks and the day review (WRAP-2).
const calendar = createCalendarSource({ files: createNotifyFiles(notifyFolder(process.env)) })
const GUARD_ON = mountLiveGuard({ app, db, mediaRoot: MEDIA_ROOT, dataRoot: DATA_ROOT, secretsRoot: SECRETS_ROOT, env: process.env, calendar, connectorUrl: CONNECTOR_URL, terminal, bars, stops: stopFiles, newId, origin: CLIENT_URL, afterWrite: () => { dailyBackup.afterWrite() }, ...alertOutputsFor(INSTANCE), commissionFree: INSTANCE === 'SIM', instance: INSTANCE, instruments, hostNowMs: SIM?.hostNowMs ?? (() => Date.now()), extraPasses: SIM?.passes })

// The daily review (D-541): its gate reads MetaTrader's balance, so it is mounted here, not inside `createApp` (D-241). With it, the statistics (D-898).
mountReview(app, { source: terminal, db, dbFile: DB_FILE, dataRoot: DATA_ROOT, now: () => new Date(), newId, commit: IDENTITY.commit, mediaRoot: MEDIA_ROOT, exportRoot: EXPORT_ROOT, env: process.env, calendar, mode: INSTANCE, slippagePoints: SIM?.slippagePoints })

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
  console.log(`  mt5  ${CONNECTOR_URL}   (optional; read when a page asks${GUARD_ON ? ', and every 5 s by the live guard' : '; the live guard is off'})`)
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
 *
 * **The backstop, not the check.** `assertPortFree` above runs before the database is opened and is
 * what keeps a port clash from migrating a journal. This covers the instant between that probe and
 * this bind, and prints the same message, from the same place, so the two can never give conflicting
 * advice — which is how the old text here came to recommend `install-startup.ps1 -Stop` long after
 * the suite had its own port, and following it killed the journal server and the connector (D-291).
 */
server.on('error', (cause: NodeJS.ErrnoException) => {
  if (cause.code !== 'EADDRINUSE') throw cause

  console.error(new PortTaken(PORT).message)
  process.exit(1)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    db.close()
    process.exit(0)
  })
}
