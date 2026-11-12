import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

import { serve } from '@hono/node-server'

import { openDb } from './db/connection.ts'
import { migrate, MIGRATIONS_DIR } from './db/migrate.ts'
import { MigrationRefused } from './db/migrate-policy.ts'
import { imageBeforeMigrations } from './db/pre-migration-image.ts'
import { liveRootOverridden, newDefaultJournalRefused, servedElsewhere } from './db/live-config.ts'
import { BACKUPS_ROOT, DATA_ROOT, DATA_ROOT_NAMED, DB_FILE, DEFAULT_DATA_ROOT, DEFAULT_DATA_ROOT_SOURCE, EXPORT_ROOT, MEDIA_ROOT, SECRETS_ROOT } from './db/paths.ts'
import { readClientBuild, readGitCommit } from './build-id.ts'
import { API_PREFIXES, assertClientBuilt } from './http/client.ts'
import { assertPortFree, JOURNAL_SERVER_PORT, PortTaken } from './http/listen.ts'
import { guardEnabled } from './live/loop.ts'
import { DEFAULT_CONNECTOR_URL } from './terminal/connector.ts'
import { refuseOtherInstanceAccounts, startingInstance } from './sim/start.ts'
import { createShell } from './start/shell.ts'
import type { ArmedJournal } from './start/journal.ts'

/**
 * The server. Local only — it binds to loopback and there is no auth, because there is one user
 * on one machine and no network (D-001).
 *
 * **A new database is migrated at startup; an existing journal is not.** The database file is the
 * app's own and nobody else writes to it, so creating one here costs nothing and a schema one version
 * behind its code is the failure that prevents. Upgrading an existing journal is a different act with a
 * different risk, and it belongs to a person: `pnpm db:migrate`, never a start. See
 * `db/migrate-policy.ts` for the morning that made the distinction necessary.
 *
 * **It listens before it loads the journal** (VERIFY-3b, D-958). Everything up to `serve` is the start — the port, the
 * database, the migration policy, the instance checks — and its imports are only what that needs. The journal's routes,
 * passes and readers (`start/journal.ts`, most of the modules) are imported right after listen, never on a request;
 * until they arrive the shell (`start/shell.ts`) answers health and the page, and holds every other request for them.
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

// A development tree never opens the journal the live checkout serves (DEPLOY-1, D-969): it reaches him by a release.
// And the live checkout serves only live.json's journal, never one a leftover HAMRAH_DATA_ROOT picked (D-969, N1).
// And a development tree beside hamrah-live makes no new journal at its default root (UX-8 item 01, D-976).
const WRONG_JOURNAL = servedElsewhere(REPO_ROOT, DATA_ROOT) ??
  liveRootOverridden({ source: DEFAULT_DATA_ROOT_SOURCE, instance: INSTANCE, dataRoot: DATA_ROOT, liveRoot: DEFAULT_DATA_ROOT }) ??
  newDefaultJournalRefused({ checkoutRoot: REPO_ROOT, source: DEFAULT_DATA_ROOT_SOURCE, named: DATA_ROOT_NAMED, dataRoot: DATA_ROOT })
if (WRONG_JOURNAL !== null) {
  console.error(WRONG_JOURNAL)
  process.exit(1)
}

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

// Read now, once, so `/api/health` describes what THIS process loaded rather than the tree today (D-308).
// `root` is the checkout this runs from — hamrah-live for his released journal (DEPLOY-1, D-969).
const IDENTITY = { root: path.resolve(REPO_ROOT), commit: readGitCommit(REPO_ROOT), build: readClientBuild(CLIENT_ROOT) }
// The MetaTrader connector — optional, always (D-241); `HAMRAH_CONNECTOR_URL` points it elsewhere (`start/journal.ts`).
const CONNECTOR_URL = process.env.HAMRAH_CONNECTOR_URL?.trim() || DEFAULT_CONNECTOR_URL
// What `mountLiveGuard` will say, said before it loads: the start-up lines print it at listen.
const GUARD_ON = guardEnabled(process.env)
const SERVED = [...API_PREFIXES]

/** `HAMRAH_START_TRACE=1` — a test seam, silent unless set (D-958): when this start listened, armed its loop, was ready. */
const trace = (event: string): void => {
  if (process.env.HAMRAH_START_TRACE === '1') console.log(`start-trace ${event} at ${String(Math.round(performance.now()))} ms`)
}

const shell = createShell({ health: { dataRoot: DATA_ROOT, mediaRoot: MEDIA_ROOT, backupsRoot: BACKUPS_ROOT, identity: IDENTITY, instance: INSTANCE }, clientRoot: CLIENT_ROOT })
const loadJournal = async (): Promise<ArmedJournal> => (await import('./start/journal.ts')).composeJournal({
  db, instance: INSTANCE, identity: IDENTITY, env: process.env, connectorUrl: CONNECTOR_URL, clientRoot: CLIENT_ROOT, clientUrl: CLIENT_URL,
  paths: { dataRoot: DATA_ROOT, mediaRoot: MEDIA_ROOT, backupsRoot: BACKUPS_ROOT, secretsRoot: SECRETS_ROOT, exportRoot: EXPORT_ROOT, dbFile: DB_FILE },
  onArmed: (loop) => { trace(`loop armed: ${loop.passes.join(' ')}`) },
})
const handOver = (journal: ArmedJournal): void => {
  shell.ready(journal)
  trace('journal ready')
}
// The simulator's journal is composed before anything serves, as it always was: its practice account is bound — or the
// start refused — before the first request, and its lines come before the banner (D-741).
if (INSTANCE === 'SIM') handOver(await loadJournal())

const server = serve({ fetch: shell.fetch, port: PORT, hostname: '127.0.0.1' }, (info) => {
  trace('listening')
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
  console.log(`  data ${DATA_ROOT}${DATA_ROOT !== DEFAULT_DATA_ROOT ? '   <- HAMRAH_DATA_ROOT is set' : DEFAULT_DATA_ROOT_SOURCE === 'live.json' ? '   (named by live.json)' : ''}`)
  // Which code (DEPLOY-1, D-969): the live checkout, or a development tree.
  console.log(`  code ${IDENTITY.root}   ${IDENTITY.commit ?? '(commit unknown)'}`)
  console.log(`  mt5  ${CONNECTOR_URL}   (optional; read when a page asks${GUARD_ON ? ', and every 5 s by the live guard' : '; the live guard is off'})`)

  // His journal: loaded now, whether or not anything asks — the loop and its gates arm with it (D-958). A load that throws
  // ends the start as a throw before listen did: said, the journal closed, exit 1 — and every held request with it. The
  // hand-over is inside it too: nothing between the load and `ready` can leave the journal open (data-integrity-reviewer).
  if (INSTANCE !== 'SIM') {
    loadJournal().then(handOver).catch((cause: unknown) => {
      console.error(cause)
      db.close()
      process.exit(1)
    })
  }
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
