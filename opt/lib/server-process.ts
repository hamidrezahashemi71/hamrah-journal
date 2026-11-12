import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { openDb } from '../../server/db/connection.ts'
import { migrate, MIGRATIONS_DIR } from '../../server/db/migrate.ts'
import { dataPathsOf } from '../../server/db/paths.ts'
import { OPT_OUT, optServerEnv, OptRunRefused, portRefusal, REPO_ROOT, runFolders, runRootRefusal, RUNS_ROOT } from './harness.ts'

/**
 * **Starting, checking and stopping an OPT journal server** (OPT-0) — `server/main.ts` exactly as `pnpm start` runs it
 * (`--client`, the built page), on a fixture copy of its own, with every folder of his desk pointed inside the run
 * (`harness.ts`). The answering server is asked which journal it opened before anything is sent to it (`e2e/health.setup.ts`'s
 * reason, D-076): a run that reached any other journal stops there.
 */
export const FIXTURE_ROOT = path.join(OPT_OUT, 'fixture')
export const FIXTURE_JOURNAL = path.join(FIXTURE_ROOT, 'journal')
const FROZEN_CLOCK = pathToFileURL(path.join(REPO_ROOT, 'opt', 'lib', 'frozen-clock.ts')).href
const MAIN = path.join(REPO_ROOT, 'server', 'main.ts')

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

function osPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => { resolve(port) })
    })
  })
}

/** A port the OS says is free and the harness says is none of his and none of a test run's. */
export async function freeOptPort(): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const port = await osPort()
    if (portRefusal(port) === null) return port
  }
  throw new OptRunRefused('no free port outside his and the test runs’ ranges after 50 tries')
}

/** A new, empty run folder under `opt/out/runs/`, named for what it is. */
export function newRunRoot(label: string): string {
  const root = path.join(RUNS_ROOT, `${label}-${String(process.pid)}-${String(Date.now())}`)
  const refusal = runRootRefusal(root)
  if (refusal !== null) throw new OptRunRefused(refusal)
  for (const folder of Object.values(runFolders(root))) fs.mkdirSync(folder, { recursive: true })
  return root
}

/**
 * The fixture journal copied into a run, and brought up to this tree's migrations **in-process** — `pnpm db:migrate`
 * refuses while anything holds 8787, and his journal always does. Only ever the copy's own database file.
 */
export function copyFixtureInto(root: string): string[] {
  if (!fs.existsSync(path.join(FIXTURE_JOURNAL, 'hamrah.db'))) throw new Error(`no fixture at ${FIXTURE_JOURNAL}: run node opt/fixture/seed.ts first`)
  const journal = runFolders(root).journal
  if (runRootRefusal(journal) !== null) throw new OptRunRefused(`${journal} is not a run's journal`)
  fs.rmSync(journal, { recursive: true, force: true })
  fs.cpSync(FIXTURE_JOURNAL, journal, { recursive: true })
  const db = openDb(dataPathsOf(journal).dbFile)
  try {
    return migrate(db, MIGRATIONS_DIR, { deliberate: true })
  } finally {
    db.close()
  }
}

export interface OptServer {
  readonly url: string
  readonly port: number
  readonly root: string
  readonly child: ChildProcess
  readonly output: () => string
  readonly stop: () => Promise<void>
}

export interface StartOptions {
  readonly root: string
  readonly guard?: 'off' | 'on'
  readonly frozenAt?: string
  /** The built page, relative to the repository: `opt/out/bundle` unless a run says otherwise. */
  readonly client?: string
}

export async function startOptServer(options: StartOptions): Promise<OptServer> {
  const port = await freeOptPort()
  const env = optServerEnv({ root: options.root, port, guard: options.guard ?? 'off', ...(options.frozenAt === undefined ? {} : { frozenAt: options.frozenAt }) }, process.env)
  const args = [...(options.frozenAt === undefined ? [] : ['--import', FROZEN_CLOCK]), MAIN, '--client', options.client ?? 'opt/out/bundle']
  const child = spawn(process.execPath, args, { cwd: REPO_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  let output = ''
  child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString() })
  child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString() })
  const exited = new Promise<void>((resolve) => { child.on('exit', () => { resolve() }) })
  const url = `http://127.0.0.1:${String(port)}`
  const stop = async (): Promise<void> => {
    if (child.exitCode === null) child.kill()
    await exited
  }

  const expected = path.resolve(runFolders(options.root).journal).toLowerCase()
  for (let waited = 0; ; waited += 100) {
    if (child.exitCode !== null) throw new Error(`the OPT server exited before answering:\n${output}`)
    if (waited > 60_000) {
      await stop()
      throw new Error(`the OPT server did not answer in 60 s:\n${output}`)
    }
    try {
      const health = (await (await fetch(`${url}/api/health`)).json()) as { data_root?: string }
      if (path.resolve(health.data_root ?? '').toLowerCase() !== expected) {
        await stop()
        throw new OptRunRefused(`the server on ${String(port)} answers for ${health.data_root ?? '(none)'}, not this run's ${expected}`)
      }
      // A gated read: the shell holds it until the journal itself is loaded (VERIFY-3b).
      if ((await fetch(`${url}/api/accounts`)).ok) break
    } catch (cause: unknown) {
      if (cause instanceof OptRunRefused) throw cause
    }
    await sleep(100)
  }
  return { url, port, root: options.root, child, output: () => output, stop }
}
