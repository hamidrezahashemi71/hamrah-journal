import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import { createServer, type Server } from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { TerminalSnapshot } from '../../shared/schemas/terminal.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { openDb } from '../db/connection.ts'
import { migrate } from '../db/migrate.ts'
import { RELEASE_TEST_PORTS } from '../dev/test-ports.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { SPAWNED_SERVER_TEST_MS } from '../test-support/spawned-server.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { appliedIn, patientHealth } from './facts.ts'
import { liveRootOf, type ReleaseLayout } from './layout.ts'
import { release, type ReleaseEffects } from './release.ts'

/**
 * **A whole release, on a scratch journal, beside his running one** (DEPLOY-1, D-969…D-971).
 *
 * A scratch repository is made from this working copy's `server/`, `shared/`, `client/` and `package.json` (its
 * `node_modules` a junction to this tree's, read only), with three commits: A, B = A + a migration, C = B + a change no
 * gate passed. His journal is a scratch `data/` beside it, created at A; the connector is a stand-in on loopback. The
 * release runs for real — its facts, its git, its live checkout, its `db:migrate` in that checkout, its health checks —
 * and only the four effects that would touch HIS services are the test's: stop and start act on the scratch journal's
 * process; install links the dependencies; build writes a two-file client.
 *
 * **Nothing here can reach his journal**: every spawned journal names the scratch root (`HAMRAH_DATA_ROOT`), a scratch
 * port, a dead connector address, the live guard off, and a temp `APPDATA` / exec / prep / SIM root; `HAMRAH_EXPORT_ROOT`
 * is removed. The one child run WITHOUT `HAMRAH_DATA_ROOT` is `db:migrate` in the live checkout — on purpose, to prove
 * `live.json` names the journal — and its port check is pointed at the scratch port. Neither 8787 nor 18813 is probed.
 */
const REPO = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))
const MODULES = path.join(REPO, 'node_modules')
const LONG = 8 * SPAWNED_SERVER_TEST_MS
let root: string, dev: string, live: string, data: string, historyFile: string
let port: number, otherPort: number
let A: string, B: string, C: string
let journal: ChildProcess | null = null
const log: string[] = []
const calls: string[] = []
const flat: TerminalSnapshot = { ...SNAPSHOT, orders: [], positions: [] }
const stub = { snapshot: flat, commit: '', server: null as Server | null, url: '' }

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-c', 'user.name=scratch', '-c', 'user.email=scratch@example.invalid', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const write = (file: string, text: string): void => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

function isolated(extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env, APPDATA: path.join(root, 'appdata'), HAMRAH_EXEC_FOLDER: path.join(root, 'exec'), HAMRAH_PREP_FOLDER: path.join(root, 'prep'),
    HAMRAH_SIM_ROOT: path.join(root, 'hamrah-sim'), HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9', HAMRAH_LIVE_GUARD: 'off',
  }
  for (const name of ['HAMRAH_DATA_ROOT', 'HAMRAH_EXPORT_ROOT', 'HAMRAH_INSTANCE', 'HAMRAH_RECORDER_FOLDER', 'PORT']) delete env[name]
  return { ...env, ...extra }
}

/**
 * **Fixed ports above the dynamic range** (`RELEASE_TEST_PORTS`): the scratch journal is stopped and started on one port
 * through the file, and an ephemeral one was taken by another worker's `listen(0)` while it was down. Free at the start,
 * or the run says so rather than talking to whatever holds it.
 */
async function assertFree(wanted: number): Promise<number> {
  const server = net.createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', () => { reject(new Error(`port ${String(wanted)} is held — a scratch release left running? Nothing of his uses it.`)) })
    server.listen(wanted, '127.0.0.1', resolve)
  })
  await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
  return wanted
}

/** `node <checkout>/server/main.ts` on the scratch journal; resolves at its banner, or rejects with its output. */
function startJournal(checkout: string, onPort: number): Promise<{ child: ChildProcess; output: () => string; code: Promise<number | null> }> {
  const child = spawn(process.execPath, [path.join(checkout, 'server', 'main.ts')], { cwd: checkout, env: isolated({ HAMRAH_DATA_ROOT: data, PORT: String(onPort) }), stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  const code = new Promise<number | null>((resolve) => { child.on('exit', resolve) })
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`no banner within 30 s:\n${output}`)) }, 30_000)
    const collect = (chunk: Buffer): void => {
      output += chunk.toString()
      if (/ {2}app {2}http/.test(output)) { clearTimeout(timer); resolve({ child, output: () => output, code }) }
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    void code.then((exit) => { clearTimeout(timer); resolve({ child, output: () => output, code: Promise.resolve(exit) }) })
  })
}

async function stopJournal(): Promise<void> {
  const child = journal
  journal = null
  // One that already ended has no 'exit' left to wait for.
  if (child === null || child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise<void>((resolve) => { child.once('exit', () => { resolve() }) })
  child.kill()
  await exited
}

/** `db:migrate` as the live checkout runs it — its own module, `live.json`'s journal; his port read as the scratch one. */
function migrateIn(checkout: string, which: 'work' | 'sim'): Promise<string> {
  const code = [
    "import path from 'node:path'", "import { pathToFileURL } from 'node:url'",
    'const at = (file) => import(pathToFileURL(path.join(process.cwd(), file)).href)',
    "const cli = await at('server/db/migrate-cli.ts')", "const paths = await at('server/db/paths.ts')", "const listen = await at('server/http/listen.ts')",
    'const scratch = Number(process.env.SCRATCH_PORT)',
    "await cli.main({ env: process.env, dataRoot: paths.DATA_ROOT, argv: JSON.parse(process.env.SCRATCH_ARGV), portFree: (asked) => asked === 8787 ? listen.assertPortFree(scratch) : Promise.reject(new Error('db:migrate asked about ' + asked)) })",
  ].join('\n')
  const env = isolated({ SCRATCH_PORT: String(port), SCRATCH_ARGV: JSON.stringify(which === 'sim' ? ['--journal', 'sim'] : []) })
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd: checkout, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString() })
    child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString() })
    child.on('exit', (exit) => { if (exit === 0) resolve(output); else reject(new Error(`db:migrate exited ${String(exit)}:\n${output}`)) })
  })
}

const effects: ReleaseEffects = {
  stop: async () => { calls.push('stop'); await stopJournal() },
  install: (checkout) => {
    calls.push('install')
    if (!fs.existsSync(path.join(checkout, 'node_modules'))) fs.symlinkSync(MODULES, path.join(checkout, 'node_modules'), 'junction')
    return Promise.resolve()
  },
  build: (checkout) => {
    calls.push('build')
    write(path.join(checkout, 'dist', 'index.html'), '<!doctype html>')
    write(path.join(checkout, 'dist', 'build.json'), JSON.stringify({ commit: git(checkout, 'rev-parse', 'HEAD'), built_at: nowIsoWithOffset(new Date()) }))
    return Promise.resolve()
  },
  migrate: (checkout, which) => { calls.push(`migrate ${which}`); return migrateIn(checkout, which) },
  start: async (checkout, repoint) => {
    calls.push(repoint ? 'start repointing' : 'start')
    stub.commit = git(checkout, 'rev-parse', 'HEAD') // the connector, restarted from the same checkout
    journal = (await startJournal(checkout, port)).child
  },
}

const layout = (): ReleaseLayout => ({
  devRoot: dev, liveRoot: live, dataRoot: data, historyFile, journalPort: port, connectorUrl: stub.url,
  simRoot: path.join(root, 'hamrah-sim'), stopPorts: [port], childEnv: isolated({}),
})
const WAITS = { portsFreeMs: 10_000, journalMs: 30_000, connectorMs: 5_000 }
/** The scratch journal's health, waited for: under the integration stage a start's module load holds its first answer past one 2 s read. */
const healthNow = (): ReturnType<typeof patientHealth> => patientHealth(port, 15)
const releaseOf = async (commitish: string, allowOpen = false): Promise<number> => {
  log.length = 0
  return release({ commitish, allowOpen }, layout(), effects, (line) => {
    log.push(line)
    if (process.env.HAMRAH_RELEASE_TRACE === '1') console.log(line)
  }, WAITS)
}
const said = (): string => log.join('\n')
const gated = (sha: string): string => JSON.stringify({ at: '2026-11-12T18:00:00+03:30', tree: git(dev, 'rev-parse', `${sha}^{tree}`), resume: false, ready: true, total_s: 1, start_time: null, stages: [] })

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-release-'))
  dev = path.join(root, 'hamrah-journal')
  live = liveRootOf(dev)
  data = path.join(dev, 'data')
  historyFile = path.join(root, 'history.jsonl')
  port = await assertFree(RELEASE_TEST_PORTS.journal)
  otherPort = await assertFree(RELEASE_TEST_PORTS.devTree)
  for (const forbidden of [8787, 18813]) expect([port, otherPort]).not.toContain(forbidden)

  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', 'server', 'shared', 'client', 'package.json'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n').map((line) => line.trim()).filter((file) => file !== '' && !file.endsWith('.test.ts') && !file.endsWith('.test.tsx'))
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(dev, file)), { recursive: true })
    fs.copyFileSync(path.join(REPO, file), path.join(dev, file))
  }
  write(path.join(dev, '.gitignore'), 'node_modules\ndist\n/live.json*\n/released.json\ndata/\nlogs/\n')
  fs.symlinkSync(MODULES, path.join(dev, 'node_modules'), 'junction')
  git(dev, 'init', '--quiet', '--initial-branch=master')
  git(dev, 'add', '-A')
  git(dev, 'commit', '--quiet', '-m', 'A')
  A = git(dev, 'rev-parse', 'HEAD')
  write(path.join(dev, 'server', 'db', 'migrations', '0999_scratch_release.sql'), 'CREATE TABLE scratch_release (id INTEGER PRIMARY KEY);\n')
  git(dev, 'add', '-A')
  git(dev, 'commit', '--quiet', '-m', 'B: a migration')
  B = git(dev, 'rev-parse', 'HEAD')
  write(path.join(dev, 'server', 'deploy', 'ungated.txt'), 'no gate passed on this\n')
  git(dev, 'add', '-A')
  git(dev, 'commit', '--quiet', '-m', 'C: never gated')
  C = git(dev, 'rev-parse', 'HEAD')
  write(historyFile, `${gated(A)}\n${gated(B)}\n`)

  // His journal as it is before the cut-over: at A's schema, running from the development tree.
  fs.mkdirSync(data, { recursive: true })
  const db = openDb(path.join(data, 'hamrah.db'))
  try { migrate(db) } finally { db.close() }
  stub.server = createServer((request, response) => {
    const body = request.url === '/snapshot' ? stub.snapshot : request.url === '/health' ? { ok: true, commit: stub.commit } : null
    response.writeHead(body === null ? 404 : 200, { 'content-type': 'application/json' }).end(JSON.stringify(body ?? { ok: false }))
  })
  stub.url = `http://127.0.0.1:${String(await listenFetchable(stub.server))}`
  journal = (await startJournal(dev, port)).child
}, LONG)

afterAll(async () => {
  await stopJournal()
  await new Promise<void>((resolve) => { if (stub.server === null) resolve(); else stub.server.close(() => { resolve() }) })
  // The junctions go first, by themselves — then nothing below can reach this tree's node_modules.
  for (const link of [path.join(dev, 'node_modules'), path.join(live, 'node_modules')]) {
    if (fs.existsSync(link)) fs.unlinkSync(link)
    if (fs.existsSync(link)) throw new Error(`${link} is still there; not removing ${root}`)
  }
  expect(fs.existsSync(path.join(MODULES, 'hono', 'package.json'))).toBe(true)
  fs.rmSync(root, { recursive: true, force: true })
}, LONG)

describe('a scratch release, end to end', () => {
  it('the first release makes hamrah-live at A — set up while his journal runs — and serves his journal from it', async () => {
    expect(await releaseOf(A), said()).toBe(0)
    expect(calls).toEqual(['install', 'build', 'stop', 'start repointing'])
    expect(JSON.parse(fs.readFileSync(path.join(live, 'released.json'), 'utf8'))).toMatchObject({ v: 1, commit: A })
    expect(git(live, 'rev-parse', 'HEAD')).toBe(A)
    expect(JSON.parse(fs.readFileSync(path.join(live, 'live.json'), 'utf8'))).toEqual({ v: 1, data_root: data })
    expect(await healthNow()).toMatchObject({ code_root: live, commit: A, data_root: data })
    expect(said()).toContain(`release — done: ${A} runs from ${live}`)
    // The setup ran while his journal still ran: install and build before the stop, live.json before it too.
    expect(said().indexOf('live.json written')).toBeLessThan(said().indexOf('stopping his journal'))
  }, LONG)

  it('a migration in the development tree does not stop a start from the live checkout — and the dev tree cannot open his journal at all', async () => {
    write(path.join(dev, 'server', 'db', 'migrations', '1000_dev_only.sql'), 'CREATE TABLE dev_only (id INTEGER PRIMARY KEY);\n')
    await stopJournal()
    journal = (await startJournal(live, port)).child
    expect(await healthNow()).toMatchObject({ code_root: live, commit: A })

    // After the cut-over a development tree refuses the journal hamrah-live serves, before its port or its database (S1).
    const fromDev = await startJournal(dev, otherPort)
    expect(await fromDev.code).toBe(1)
    expect(fromDev.output()).toContain('Refusing to open this journal from a development tree')
    expect(fromDev.output()).toContain(`served   from ${live}`)
    expect(appliedIn(path.join(data, 'hamrah.db'))).not.toContain('1000_dev_only.sql')
  }, LONG)

  it('refuses a commit no gate passed, and stops nothing', async () => {
    const before = await healthNow()
    expect(before).toMatchObject({ code_root: live, commit: A }) // running — so "unchanged" below means something
    calls.length = 0
    expect(await releaseOf(C), said()).toBe(1)
    expect(said()).toContain('its full gate is not recorded green')
    expect(said()).toContain('Nothing was stopped or changed.')
    expect(calls).toEqual([])
    expect(await healthNow()).toEqual(before)
    expect(git(live, 'rev-parse', 'HEAD')).toBe(A)
  }, LONG)

  it('refuses while MetaTrader shows a position or an order, and stops nothing', async () => {
    const before = await healthNow()
    expect(before).toMatchObject({ code_root: live, commit: A })
    stub.snapshot = SNAPSHOT
    try {
      expect(await releaseOf(B), said()).toBe(1)
    } finally {
      stub.snapshot = flat
    }
    expect(said()).toContain('1 open position(s) and 1 pending order(s)')
    expect(calls).toEqual([])
    expect(await healthNow()).toEqual(before)
  }, LONG)

  it('-Check prints B\'s plan and does nothing else', async () => {
    const before = await healthNow()
    expect(before).toMatchObject({ code_root: live, commit: A })
    calls.length = 0
    log.length = 0
    expect(await release({ commitish: B, allowOpen: false, check: true }, layout(), effects, (line) => { log.push(line) }, WAITS), said()).toBe(0)
    expect(said()).toContain('migrates 0999_scratch_release.sql')
    expect(said()).toContain('checked only (-Check): nothing was stopped or changed.')
    expect(calls).toEqual([])
    expect(await healthNow()).toEqual(before)
    expect(git(live, 'rev-parse', 'HEAD')).toBe(A)
  }, LONG)

  it('releases B: stop, check out, migrate in the live checkout with the image named, start — health says B from hamrah-live', async () => {
    expect(await releaseOf(B), said()).toBe(0)
    expect(calls).toEqual(['stop', 'migrate work', 'start']) // the shortcuts were re-pointed once, by A's release
    expect(JSON.parse(fs.readFileSync(path.join(live, 'released.json'), 'utf8'))).toMatchObject({ commit: B })
    expect(git(live, 'rev-parse', 'HEAD')).toBe(B)
    expect(said()).toContain(`db:migrate — journal ${data}`) // live.json named it: that child ran with no HAMRAH_DATA_ROOT
    expect(said()).toContain('db:migrate — applied 1: 0999_scratch_release.sql')
    expect(said()).toMatch(/image before anything was applied: .*pre-migration-0999-/)
    expect(fs.readdirSync(path.join(data, 'backups')).some((name) => name.startsWith('pre-migration-0999-'))).toBe(true)
    expect(appliedIn(path.join(data, 'hamrah.db'))).toContain('0999_scratch_release.sql')
    expect(await healthNow()).toMatchObject({ code_root: live, commit: B, data_root: data })
  }, LONG)

  it('refuses the rollback to A while the journal holds 0999 — the image goes back first — and stops nothing', async () => {
    const before = await healthNow()
    expect(before).toMatchObject({ code_root: live, commit: B })
    calls.length = 0
    expect(await releaseOf(A), said()).toBe(1)
    expect(said()).toContain('his journal holds 0999_scratch_release.sql')
    expect(calls).toEqual([])
    expect(await healthNow()).toEqual(before)
    expect(git(live, 'rev-parse', 'HEAD')).toBe(B)
  }, LONG)
})
