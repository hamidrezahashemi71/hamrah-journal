import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

import { readClientBuild } from '../build-id.ts'
import { openDb } from '../db/connection.ts'
import { readLiveConfig } from '../db/live-config.ts'
import { recordsIn } from '../dev/verify-history.ts'
import { simLayout } from '../sim/launch-config.ts'
import { createTerminalSource } from '../terminal/connector.ts'
import type { ReleaseLayout } from './layout.ts'
import { samePath } from './layout.ts'
import type { HealthAnswer, LiveState, ReleaseFacts } from './release-plan.ts'

/** Written in the live checkout after a release came up healthy (gitignored): its commit and when. */
export const RELEASED_FILE = 'released.json'

/**
 * **Everything a release decides from, read before anything is touched** (DEPLOY-1, D-971). Reads only: git queries,
 * `schema_migrations` through a read-only connection, two GETs (his journal's health, the connector's snapshot) and a
 * port probe. Nothing here writes a row or a ref; the one file is SQLite's own — a read of a stopped WAL journal makes
 * its `-wal`/`-shm` sidecars, as any reader does.
 */

/** `git <args>` in `cwd`, its trimmed output; a failure throws with git's own words. */
export function git(cwd: string, args: readonly string[]): string {
  return execFileSync('git', [...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function gitOrNull(cwd: string, args: readonly string[]): string | null {
  try {
    return git(cwd, args)
  } catch {
    return null
  }
}

/**
 * A journal's `schema_migrations`, or null when there is no `hamrah.db`. **Read-only** (`openDb`'s reader: no WAL switch,
 * nothing written) — his journal may be running, and a reader is all this is (D-898's rule).
 */
export function appliedIn(dbFile: string): string[] | null {
  if (!fs.existsSync(dbFile)) return null
  const db = openDb(dbFile, { readonly: true })
  try {
    return db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((row) => (row as { version: string }).version)
  } finally {
    db.close()
  }
}

/** Whether something listens on loopback `port`: a connect that succeeds. Binds nothing. */
export function portHeld(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1', timeout: 1000 })
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('timeout', () => { socket.destroy(); resolve(false) })
    socket.once('error', () => { resolve(false) })
  })
}

export async function getJson(url: string): Promise<unknown> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) })
    return response.ok ? await response.json() : null
  } catch {
    return null
  }
}

/**
 * His journal's health, asked up to five times (each read bounded at 2 s, so ≤ 10 s): a journal just started is loading
 * its modules, and its first answer can wait past one bound — that is a busy journal, not "something that is not his".
 * No timer: a refused connection is an answer at once, and a slow one is its own wait.
 */
export async function patientHealth(port: number, attempts = 5): Promise<HealthAnswer | null> {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const health = await journalHealth(port)
    if (health !== null || !(await portHeld(port))) return health
  }
  return null
}

export async function journalHealth(port: number): Promise<HealthAnswer | null> {
  const body = await getJson(`http://127.0.0.1:${String(port)}/api/health`)
  return body !== null && typeof body === 'object' ? body : null
}

const lines = (text: string | null): string[] => (text ?? '').split(/\r?\n/).filter((line) => line.trim() !== '')

function liveState(layout: ReleaseLayout): LiveState {
  const live = layout.liveRoot
  if (!fs.existsSync(live)) return { state: 'absent' }
  const common = (cwd: string): string | null => gitOrNull(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  const ours = common(live)
  const dev = common(layout.devRoot)
  return {
    state: 'present',
    worktreeOfDev: ours !== null && dev !== null && samePath(ours, dev) && !samePath(live, layout.devRoot),
    dirty: lines(gitOrNull(live, ['status', '--porcelain', '--untracked-files=all'])),
    head: gitOrNull(live, ['rev-parse', 'HEAD']),
    liveConfigRoot: readLiveConfig(live)?.data_root ?? null,
  }
}

const changed = (cwd: string, from: string | null, to: string): string[] | null => {
  if (from === null || gitOrNull(cwd, ['cat-file', '-e', `${from}^{commit}`]) === null) return null
  const diff = gitOrNull(cwd, ['diff', '--name-only', from, to])
  return diff === null ? null : lines(diff)
}

export async function gatherFacts(commitish: string, allowOpen: boolean, layout: ReleaseLayout): Promise<ReleaseFacts> {
  const dev = layout.devRoot
  const sha = gitOrNull(dev, ['rev-parse', '--verify', '--quiet', `${commitish}^{commit}`])
  const target = sha === null ? null : { sha, tree: git(dev, ['rev-parse', `${sha}^{tree}`]) }
  const live = target === null ? ({ state: 'absent' } as const) : liveState(layout)
  const held = await portHeld(layout.journalPort)
  const history = fs.existsSync(layout.historyFile) ? fs.readFileSync(layout.historyFile, 'utf8') : ''
  const migrations = target === null ? [] : lines(git(dev, ['ls-tree', '--name-only', target.sha, 'server/db/migrations/']))
  const head = live.state === 'present' ? live.head : null
  const built = live.state === 'present' ? readClientBuild(path.join(layout.liveRoot, 'dist'))?.commit ?? null : null
  return {
    commitish,
    target,
    records: recordsIn(history),
    applied: appliedIn(path.join(layout.dataRoot, 'hamrah.db')),
    targetMigrations: migrations.map((file) => path.posix.basename(file)).filter((file) => file.endsWith('.sql')).sort(),
    targetReadsLiveJson: target !== null && gitOrNull(dev, ['cat-file', '-e', `${target.sha}:server/db/live-config.ts`]) !== null,
    simApplied: appliedIn(path.join(simLayout(layout.simRoot).journal, 'hamrah.db')),
    terminal: await createTerminalSource(layout.connectorUrl).read(),
    allowOpen,
    holder: held ? { held: true, health: await patientHealth(layout.journalPort) } : { held: false },
    live,
    changedSinceHead: target === null ? null : changed(dev, head, target.sha),
    installed: fs.existsSync(path.join(layout.liveRoot, 'node_modules', '.modules.yaml')),
    released: fs.existsSync(path.join(layout.liveRoot, RELEASED_FILE)),
    changedSinceBuild: target === null ? null : changed(dev, built, target.sha),
  }
}
