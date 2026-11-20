import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { openDb } from '../server/db/connection.ts'
import { E2E_DATA_ROOT, MAX_SHARDS } from '../server/db/e2e-root.ts'
import { migrate, MIGRATIONS_DIR } from '../server/db/migrate.ts'
import { dataPathsOf } from '../server/db/paths.ts'
import { currentRun, DEFAULT_API_PORT, rawCorePorts, testShard } from '../server/dev/test-ports.ts'

/**
 * **This shard's raw-core journal, for `raw-core.spec.ts`** (MOD-0, D-1056; `specs\HAMRAH_MODULES_SPEC_v0.1.md` §5 C17):
 * his journal's code started as a raw install would meet it — every module off, no pack — and Vite in front of it.
 *
 * **What is switched off, and how** (the brief asks it said):
 * - **MetaTrader** (the connector, the recorder EA, `HamrahExecutor`, the `HamrahPrep` indicator): absent, as on a machine
 *   without it — the connector at `127.0.0.1:9`, and `APPDATA`, `HAMRAH_EXEC_FOLDER`, `HAMRAH_PREP_FOLDER` inside the
 *   root, so every MetaTrader folder is an empty one of its own and his Common folder is never reachable.
 * - **`ai`, `telegram`**: no key, no token — the secrets folder is empty, as a new journal's is.
 * - **`mentor`**: no lessons (a new journal holds none; the seeds are a press) and no tip window (`tipWindowFor` draws
 *   none for any `HAMRAH_DATA_ROOT`).
 * - **`sim`**: its root inside this one and no client (`HAMRAH_SIM_ROOT`, `HAMRAH_SIM_CLIENT=none`).
 * - **`signals`, `prep`, `breakouts`, `chart-lines`, `executor`'s passes**: armed, with nothing to read — no MetaTrader.
 * - **The style pack's seeds**: migration 0029's setup `SP2L@1.0` (its checklist by cascade) and 0047's eight waiting-list
 *   tasks, deleted before the journal opens (his plan-mode Q2). The app's own `NONE` row and the two AI sources stay.
 * - **Not switched off** (his Q3): the live guard and the plan-lapse rule run as shipped — core's own loop, with
 *   MetaTrader absent. No other `HAMRAH_*` switch of the shard's environment reaches this journal.
 */
const REPO = fileURLToPath(new URL('..', import.meta.url))
const VITE = path.join(REPO, 'node_modules', 'vite', 'bin', 'vite.js')

export const RAW_PORTS = rawCorePorts(testShard(currentRun().api - DEFAULT_API_PORT + 1, MAX_SHARDS))
export const RAW_WEB = `http://127.0.0.1:${String(RAW_PORTS.web)}`

/** What a fresh journal's migrations seed of his style, and how many rows each is (his Q2). */
export const SEEDED_STYLE = { setup: 'SP2L@1.0', waitTasks: 8 } as const

export interface RawCore {
  readonly journalRoot: string
  stop(): Promise<void>
}

/** Created and migrated as a start would create it, then his seeds taken out — before any server opens it. */
function prepareJournal(journalRoot: string): void {
  fs.mkdirSync(journalRoot, { recursive: true })
  const db = openDb(dataPathsOf(journalRoot).dbFile)
  try {
    migrate(db, MIGRATIONS_DIR)
    const setups = db.prepare('DELETE FROM setups WHERE id = ?').run(SEEDED_STYLE.setup).changes
    const tasks = db.prepare('DELETE FROM wait_tasks').run().changes
    if (setups !== 1 || tasks !== SEEDED_STYLE.waitTasks) {
      throw new Error(`the migrations no longer seed what MOD-0 found: ${String(setups)} setup(s), ${String(tasks)} waiting-list task(s)`)
    }
  } finally {
    db.close()
  }
}

/** The shard's environment, less every `HAMRAH_*` switch and port — then only what a raw install on this machine has. */
function rawEnv(root: string, journalRoot: string): NodeJS.ProcessEnv {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('HAMRAH_') && name.toUpperCase() !== 'PORT'))
  return {
    ...inherited,
    PORT: String(RAW_PORTS.api),
    HAMRAH_WEB_PORT: String(RAW_PORTS.web),
    HAMRAH_DATA_ROOT: journalRoot,
    HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9',
    APPDATA: path.join(root, 'appdata'),
    HAMRAH_EXEC_FOLDER: path.join(root, 'mt5-exec'),
    HAMRAH_PREP_FOLDER: path.join(root, 'mt5-prep'),
    HAMRAH_SIM_ROOT: path.join(root, 'sim'),
    HAMRAH_SIM_CLIENT: 'none',
  }
}

const exited = (child: ChildProcess): Promise<void> => new Promise((resolve) => {
  if (child.exitCode !== null) resolve()
  else child.once('exit', () => { resolve() })
})

async function until(ready: () => Promise<boolean>, what: string, ms = 60_000): Promise<void> {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (await ready().catch(() => false)) return
    await new Promise((resolve) => { setTimeout(resolve, 250) })
  }
  throw new Error(`${what} did not come up in ${String(ms / 1000)} s`)
}

export async function startRawCore(): Promise<RawCore> {
  const root = RAW_PORTS.dataRoot
  if (!path.resolve(root).startsWith(`${E2E_DATA_ROOT}${path.sep}`)) throw new Error(`${root} is not under data-e2e/`)
  fs.rmSync(root, { recursive: true, force: true })
  const journalRoot = path.join(root, 'journal')
  prepareJournal(journalRoot)

  const env = rawEnv(root, journalRoot)
  // Its output kept beside it, for a red run's evidence; the reset that empties the shard empties it too.
  const log = fs.openSync(path.join(root, 'servers.log'), 'a')
  const journal = spawn(process.execPath, [path.join(REPO, 'server', 'main.ts')], { cwd: REPO, env, stdio: ['ignore', log, log], windowsHide: true })
  const vite = spawn(process.execPath, [VITE], { cwd: REPO, env, stdio: ['ignore', log, log], windowsHide: true })
  const stop = async (): Promise<void> => {
    for (const child of [vite, journal]) if (child.exitCode === null) child.kill()
    await Promise.all([vite, journal].map(exited))
    fs.closeSync(log)
  }
  try {
    // Asked which journal it opened before anything is sent to it (D-070's lesson).
    await until(async () => {
      const health = await fetch(`http://127.0.0.1:${String(RAW_PORTS.api)}/api/health`)
      return health.ok && path.resolve(((await health.json()) as { data_root: string }).data_root) === path.resolve(journalRoot)
    }, 'the raw-core journal')
    await until(async () => (await fetch(`${RAW_WEB}/`)).ok, "the raw-core journal's Vite")
  } catch (cause: unknown) {
    await stop()
    throw cause
  }
  return { journalRoot, stop }
}
