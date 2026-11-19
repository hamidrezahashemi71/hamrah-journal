import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { openDb } from '../db/connection.ts'
import { MIGRATIONS_DIR } from '../db/migrate.ts'
import { dataPathsOf } from '../db/paths.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { SPAWNED_SERVER_TEST_MS } from '../test-support/spawned-server.ts'

/**
 * **A real `node server/main.ts` of his journal: it listens first, then arms every safety job — with nothing asking**
 * (VERIFY-3b, D-958). Spawned, because what is under test is the start's order. The process says when it listened, armed
 * its loop and was ready through `HAMRAH_START_TRACE` (a test seam, silent unless set); each time is its own clock's.
 *
 * Never his: every root is a `mkdtemp`, every port the OS's, the connector a port nothing serves, and every folder a pass
 * could reach — MetaTrader's Common folder is found through `APPDATA` — is inside the temp root. The guard is ON (its
 * first tick is 5 s after arming; the process is gone well before), so the trace names it as it would at his logon.
 */
const MAIN = fileURLToPath(new URL('../main.ts', import.meta.url))
/** The bound: every safety job on the armed loop within 15 s of listen, with no request (the owner's ruling, 2026-11-11). */
const BOUND_MS = 15_000
const TRACE = /start-trace (listening|loop armed: ([^\n]*?)|journal ready) at (\d+) ms/g

const scratch: string[] = []
const running = new Set<ChildProcess>()
afterAll(async () => {
  // A start that failed its test is still ours to end: a live server holds its journal, and its root cannot be removed.
  await Promise.all([...running].map((child) => new Promise<void>((resolve) => { child.once('exit', () => { resolve() }); child.kill() })))
  for (const root of scratch.splice(0)) fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
})

async function freePort(): Promise<number> {
  const server = net.createServer()
  const port = await new Promise<number>((resolve) => { server.listen(0, '127.0.0.1', () => { resolve((server.address() as AddressInfo).port) }) })
  await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
  return port
}

interface Trace { listening?: number; armed?: { at: number; passes: string[] }; ready?: number }

function traceOf(output: string): Trace {
  const trace: Trace = {}
  for (const [, event, passes, at] of output.matchAll(TRACE)) {
    if (event === 'listening') trace.listening = Number(at)
    else if (event === 'journal ready') trace.ready = Number(at)
    else trace.armed = { at: Number(at), passes: (passes ?? '').split(' ') }
  }
  return trace
}

/**
 * Start his journal on a fresh root; `onListening` runs the moment it says it listens. Resolves once it is ready, once the
 * bound has passed since it listened, or once it has exited — then it is ended, so a loop that never arms fails the
 * bound's assertions by name rather than a hook's timeout.
 */
async function startHis(root: string, onListening: (api: string) => Promise<void> = () => Promise.resolve(), preloads: readonly string[] = []) {
  const port = await freePort()
  const child = spawn(process.execPath, [...preloads.flatMap((preload) => ['--import', preload]), MAIN], {
    env: {
      ...process.env, HAMRAH_INSTANCE: '', HAMRAH_DATA_ROOT: path.join(root, 'data'), PORT: String(port), HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9',
      HAMRAH_LIVE_GUARD: 'on', HAMRAH_START_TRACE: '1', APPDATA: path.join(root, 'appdata'), HAMRAH_EXEC_FOLDER: path.join(root, 'exec'),
      HAMRAH_PREP_FOLDER: path.join(root, 'prep'), HAMRAH_SIM_ROOT: path.join(root, 'sim'),
    },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 30_000,
  })
  running.add(child)
  let output = ''
  let asked: Promise<void> = Promise.resolve()
  let deadline: NodeJS.Timeout | undefined
  const done = new Promise<{ code: number | null }>((resolve) => { child.once('exit', (code) => { running.delete(child); resolve({ code }) }) })
  await new Promise<void>((resolve) => {
    const collect = (chunk: Buffer): void => {
      const before = traceOf(output)
      output += chunk.toString()
      const now = traceOf(output)
      if (before.listening === undefined && now.listening !== undefined) {
        asked = onListening(`http://127.0.0.1:${String(port)}`)
        deadline = setTimeout(resolve, BOUND_MS + 500)
      }
      if (now.ready !== undefined) resolve()
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    void done.then(() => { resolve() })
  })
  clearTimeout(deadline)
  await asked
  child.kill()
  const { code } = await done
  return { code, output, trace: traceOf(output) }
}

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-lazy-start-'))
  scratch.push(root)
  return root
}

describe('his journal, started with nothing asking', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  let started: Awaited<ReturnType<typeof startHis>>
  beforeAll(async () => { started = await startHis(tempRoot()) }, SPAWNED_SERVER_TEST_MS)

  const armedWithin = (names: readonly string[]): void => {
    const { listening, armed } = started.trace
    expect(listening, started.output).toBeDefined()
    expect(armed?.passes, started.output).toEqual(expect.arrayContaining([...names]))
    expect((armed?.at ?? Infinity) - (listening ?? 0), 'ms from listen to the loop armed').toBeLessThanOrEqual(BOUND_MS)
  }

  it('the risk guard is on the armed loop within the bound', () => { armedWithin(['guard']) })
  it('the executor’s gates (its pass, fed by the guard’s judgings) are on it', () => { armedWithin(['executor']) })
  it('the recorder and connector readers — the guard’s tick: positions, pictures, calendar, quotes — are on it', () => { armedWithin(['guard']) })
  it('the prep watcher is on it', () => { armedWithin(['prep']) })
  it('SIG-A’s detector clock — the shadow pass and the condition engine — is on it', () => { armedWithin(['signals', 'conditions']) })
  it('WATCH-1’s day_watch writer — the shadow pass — is on it', () => { armedWithin(['signals']) })
  it('the lapse rule — plans closing by themselves, in the morning sweep’s place (UX-11 item 14) — is on it', () => { armedWithin(['plan-lapse']) })

  it('listens before it loads, and is handed over only once its loop is armed', () => {
    const { listening, armed, ready } = started.trace
    expect(listening).toBeLessThan(armed?.at ?? -1)
    expect(armed?.at).toBeLessThanOrEqual(ready ?? -1)
    expect(started.output.indexOf('loop armed')).toBeLessThan(started.output.indexOf('journal ready'))
  })
})

describe('his journal, asked the moment it listens', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  const answers: Record<string, { status: number; body: string }> = {}
  const ask = async (api: string, where: string, key: string): Promise<void> => {
    const response = await fetch(`${api}${where}`)
    answers[key] = { status: response.status, body: await response.text() }
  }

  beforeAll(async () => {
    let api = ''
    await startHis(tempRoot(), async (at) => {
      api = at
      await Promise.all([ask(at, '/api/health', 'health at listen'), ask(at, '/api/accounts', 'accounts at listen')])
      // Answered by now — the accounts read only once the journal was ready — so these are the journal's own.
      await Promise.all([ask(at, '/api/health', 'health after'), ask(at, '/api/accounts', 'accounts after')])
    })
    expect(api).not.toBe('')
  }, SPAWNED_SERVER_TEST_MS)

  it('health answers the same from the shell as from the journal', () => {
    expect(answers['health at listen']?.status).toBe(200)
    expect(answers['health at listen']).toEqual(answers['health after'])
  })

  it('a feature request sent at listen is answered whole — 200, the same body as after', () => {
    expect(answers['accounts at listen']).toEqual({ status: 200, body: '[]' })
    expect(answers['accounts at listen']).toEqual(answers['accounts after'])
  })
})

describe('a journal behind its code is refused before listen, as before', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  it('exits 1 with the refusal, and never listens', async () => {
    const root = tempRoot()
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    const subset = path.join(root, 'migrations-so-far')
    fs.mkdirSync(subset, { recursive: true })
    for (const file of all.slice(0, -1)) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(subset, file))
    const { dbFile, mediaRoot } = dataPathsOf(path.join(root, 'data'))
    fs.mkdirSync(mediaRoot, { recursive: true })
    const db = openDb(dbFile)
    migrateDeliberately(db, subset)
    db.close()

    const { code, output, trace } = await startHis(root)
    expect(code, output).toBe(1)
    expect(output).toContain('Refusing to migrate this journal')
    expect(output).toContain(all.at(-1) ?? 'no migration')
    expect(trace, 'it listened, armed or was ready').toEqual({})
    expect(output).not.toContain('<- open this')
  })
})

/**
 * The journal's import made to fail after listen — by a module hook preloaded into this test's process alone, so the
 * failure path is the real one and nothing in the server exists for the test (data-integrity-reviewer, VERIFY-3b).
 */
const FAILING_LOAD = `data:text/javascript,${encodeURIComponent([
  "import { registerHooks } from 'node:module'",
  'registerHooks({ resolve(specifier, context, next) {',
  '  const resolved = next(specifier, context)',
  "  if (resolved.url.endsWith('/server/start/journal.ts')) throw new Error('the journal could not be loaded (a test of the failure path)')",
  '  return resolved',
  '} })',
].join('\n'))}`

describe('a journal that fails to load after listen ends the start', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  it('says why and exits 1 — and the request it held fails with it, never a 404', async () => {
    let held = 'not asked'
    const { code, output, trace } = await startHis(tempRoot(), async (api) => {
      try {
        held = `answered ${String((await fetch(`${api}/api/accounts`)).status)}`
      } catch {
        held = 'failed with the process'
      }
    }, [FAILING_LOAD])
    expect(code, output).toBe(1)
    expect(output).toContain('the journal could not be loaded (a test of the failure path)')
    expect(trace.listening, output).toBeDefined()
    expect(trace.armed).toBeUndefined()
    expect(held).toBe('failed with the process')
  })
})
