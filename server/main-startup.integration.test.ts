import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

import { openDb } from './db/connection.ts'
import { MIGRATIONS_DIR } from './db/migrate.ts'
import { dataPathsOf } from './db/paths.ts'
import { migrateDeliberately } from './test-support/migrate.ts'
import { SPAWNED_SERVER_TEST_MS } from './test-support/spawned-server.ts'

/**
 * **What a real `node server/main.ts` does to a journal it should not touch.**
 *
 * Spawned rather than imported, because the thing under test is the *order of the top-level statements*
 * — the port before the database — and importing the module would run them in whatever order the
 * importer happened to want. Nothing else in this repository starts the server in a test; these three
 * cases are the reason to.
 *
 * Every case gets a `mkdtemp` data root and an ephemeral port. **None of them can reach `data/` or
 * 8787**: the root is passed explicitly and the port is one the OS just handed back
 * (`server/dev/test-ports.test.ts` is the guard that says so for the e2e run; this is the same rule
 * applied to the one test that starts a server).
 */
const MAIN = fileURLToPath(new URL('./main.ts', import.meta.url))

const scratch: string[] = []
const holders: net.Server[] = []

afterEach(async () => {
  for (const root of scratch.splice(0)) fs.rmSync(root, { recursive: true, force: true })
  await Promise.all(
    holders.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve()
          })
        }),
    ),
  )
})

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-start-'))
  scratch.push(root)
  return root
}

/** A port with a listener on it, held for the duration of the test. */
async function takenPort(): Promise<number> {
  const server = net.createServer()
  holders.push(server)
  return new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as AddressInfo).port)
    })
  })
}

/** A port nothing is on. */
async function freePort(): Promise<number> {
  const server = net.createServer()
  const port = await new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as AddressInfo).port)
    })
  })
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve()
    })
  })
  return port
}

interface Started {
  readonly code: number | null
  readonly output: string
}

/**
 * Start the server and wait. If `until` appears in its output it is killed and that is the result;
 * otherwise the result is however it exited on its own.
 */
async function startServer(root: string, port: number, until?: RegExp): Promise<Started> {
  const child = spawn(process.execPath, [MAIN], {
    env: { ...process.env, HAMRAH_DATA_ROOT: root, PORT: String(port), HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9', HAMRAH_LIVE_GUARD: 'off' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  let output = ''
  let matched = false

  return new Promise<Started>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error(`the server neither matched nor exited within 30s. Output:\n${output}`))
    }, 30_000)

    const collect = (chunk: Buffer): void => {
      output += chunk.toString()
      if (until !== undefined && !matched && until.test(output)) {
        matched = true
        child.kill()
      }
    }

    child.stdout.on('data', collect)
    child.stderr.on('data', collect)

    /**
     * **Resolved on `exit`, never on the match.** A killed server still holds `hamrah.db` open for as
     * long as it takes to die, and this test reads that database and then deletes its folder — so
     * resolving when the banner appeared gave an `EPERM` on the `rmSync` and a locked file on the read.
     * Waiting for the process to be gone is the whole fix.
     */
    child.on('exit', (code) => {
      clearTimeout(timer)
      resolve({ code: matched ? null : code, output })
    })
  })
}

/** The versions a database on disk records, or `null` if there is no database at all. */
function appliedIn(root: string): string[] | null {
  const { dbFile } = dataPathsOf(root)
  if (!fs.existsSync(dbFile)) return null

  const db = openDb(dbFile, { readonly: true })
  try {
    return db
      .prepare('SELECT version FROM schema_migrations ORDER BY version')
      .all()
      .map((row) => (row as { version: string }).version)
  } finally {
    db.close()
  }
}

/** Every real migration but the last — a journal one version behind its code, as a pull leaves it. */
function journalOneBehind(root: string): { applied: string[]; withheld: string } {
  const all = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort()
  const withheld = all.at(-1)
  if (withheld === undefined) throw new Error('there are no migrations, so this test cannot be written')

  const subset = path.join(root, 'migrations-so-far')
  fs.mkdirSync(subset, { recursive: true })
  for (const file of all.slice(0, -1)) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(subset, file))

  const { dbFile, mediaRoot } = dataPathsOf(root)
  fs.mkdirSync(mediaRoot, { recursive: true })
  const db = openDb(dbFile)
  try {
    return { applied: migrateDeliberately(db, subset), withheld }
  } finally {
    db.close()
  }
}

describe('a start never upgrades an existing journal', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  it('refuses, names the pending file and the command, and applies nothing', async () => {
    const root = tempRoot()
    const { applied, withheld } = journalOneBehind(root)
    expect(applied.length, 'the fixture is a journal with migrations already applied').toBeGreaterThan(0)

    const started = await startServer(root, await freePort())

    expect(started.code, started.output).toBe(1)
    expect(started.output).toContain('Refusing to migrate this journal')
    expect(started.output).toContain(withheld)
    expect(started.output).toContain('pnpm db:migrate')

    // The whole claim: the schema did not move.
    expect(appliedIn(root)).toEqual(applied)
    expect(appliedIn(root)).not.toContain(withheld)
  })

  /**
   * **And it does not take an image either.** A pre-migration image is a copy of the journal (D-261);
   * writing one for a migration that is then refused would leave a backup nobody asked for and imply
   * something had been attempted.
   */
  it('takes no pre-migration image for a migration it refuses', async () => {
    const root = tempRoot()
    journalOneBehind(root)

    await startServer(root, await freePort())

    const { backupsRoot } = dataPathsOf(root)
    const images = fs.existsSync(backupsRoot) ? fs.readdirSync(backupsRoot) : []
    expect(images.filter((name) => name.startsWith('pre-migration'))).toEqual([])
  })
})

/**
 * **Red-proof #4 — the ordering, on its own.**
 *
 * This case is deliberately one the migration policy would *allow*: an empty data root, so the plan is
 * `create` and nothing refuses it. The only thing standing between a busy port and a migrated database
 * is that the port is claimed first. Move `assertPortFree` back below `openDb` and this test fails
 * while every other test in the repository still passes.
 */
describe('nothing is migrated before the port is secured', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  it('creates no database at all when the port is already taken', async () => {
    const root = tempRoot()
    const port = await takenPort()

    const started = await startServer(root, port)

    expect(started.code, started.output).toBe(1)
    expect(started.output).toContain('already in use')
    expect(started.output).toContain('nothing was migrated')
    expect(appliedIn(root), 'no database was created, let alone migrated').toBeNull()
  })
})

/**
 * The other side of the policy, end to end: a fresh journal still comes up by itself. A first run on a
 * new machine must not need a command nobody has been told about.
 */
describe('a brand-new journal is still created and migrated by a start', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  it('migrates everything and serves, with nobody asking', async () => {
    const root = tempRoot()

    const started = await startServer(root, await freePort(), /<- open this/)

    expect(started.output).toContain('migrated:')
    expect(appliedIn(root)?.length ?? 0).toBeGreaterThan(0)
  })
})
