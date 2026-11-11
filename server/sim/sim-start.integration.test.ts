import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { openDb } from '../db/connection.ts'
import { MIGRATIONS_DIR } from '../db/migrate.ts'
import { dataPathsOf } from '../db/paths.ts'
import { brokerUnix, writeBarDay, type BarDay } from '../test-support/bar-day.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { startTestReplay, type TestReplay } from '../test-support/replay.ts'
import { SPAWNED_SERVER_TEST_MS } from '../test-support/spawned-server.ts'
import { createAccount } from '../repository/accounts.ts'

/**
 * **A real `node server/main.ts`, started as `pnpm sim` starts it, and as his journal** (SIM-1, D-734…D-737) — spawned,
 * because what is under test is the start's order: the instance's refusals before the port or the database, the clock
 * before any module reads it. Every root is a `mkdtemp` and every port the OS's: none can reach `data/`, 8787 or 18813.
 */
const MAIN = fileURLToPath(new URL('../main.ts', import.meta.url))
const PRELOAD = pathToFileURL(fileURLToPath(new URL('./sim-time.ts', import.meta.url))).href
const scratch: string[] = []

function tempRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-sim-start-'))
  scratch.push(root)
  return root
}

async function freePort(): Promise<number> {
  const server = net.createServer()
  const port = await new Promise<number>((resolve) => { server.listen(0, '127.0.0.1', () => { resolve((server.address() as AddressInfo).port) }) })
  await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
  return port
}

interface Running {
  readonly child: ChildProcess
  readonly done: Promise<{ code: number | null; output: string }>
  readonly ready: Promise<string>
}

function start(env: NodeJS.ProcessEnv, preload: boolean, client: readonly string[] = []): Running {
  const child = spawn(process.execPath, [...(preload ? ['--import', PRELOAD] : []), MAIN, ...client], {
    env: { ...process.env, HAMRAH_LIVE_GUARD: 'off', ...env }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  })
  let output = ''
  let announce: (line: string) => void = () => undefined
  const ready = new Promise<string>((resolve) => { announce = resolve })
  const collect = (chunk: Buffer): void => {
    output += chunk.toString()
    if (/ {2}app {2}http/.test(output)) announce(output)
  }
  child.stdout?.on('data', collect)
  child.stderr?.on('data', collect)
  const done = new Promise<{ code: number | null; output: string }>((resolve) => { child.once('exit', (code) => { resolve({ code, output }) }) })
  return { child, done, ready }
}

function simEnv(root: string, port: number, replayUrl: string): NodeJS.ProcessEnv {
  return {
    HAMRAH_INSTANCE: 'SIM', HAMRAH_DATA_ROOT: root, PORT: String(port), HAMRAH_CONNECTOR_URL: replayUrl,
    HAMRAH_RECORDER_FOLDER: path.join(root, 'mt5'), HAMRAH_EXEC_FOLDER: path.join(root, 'mt5', 'exec'),
  }
}

let day: BarDay
let replay: TestReplay

beforeAll(async () => {
  day = writeBarDay([{ time: brokerUnix('2025-03-12T01:05:00'), open: 290_000, high: 290_100, low: 289_900, close: 290_050, spread: 16 }], '2025-03-12', { offsetMinutes: 120 })
  replay = await startTestReplay({ config: day.config })
})
afterAll(async () => {
  await replay.close()
  day.remove()
  for (const root of scratch.splice(0)) fs.rmSync(root, { recursive: true, force: true })
})

describe('a SIM journal starting', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  it('refuses every collision with his journal at once, before it opens anything', async () => {
    const root = tempRoot()
    const env = { HAMRAH_INSTANCE: 'SIM', HAMRAH_DATA_ROOT: root, PORT: String(await freePort()), HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:18813' }
    const { code, output } = await start({ ...env, HAMRAH_RECORDER_FOLDER: '', HAMRAH_EXEC_FOLDER: '' }, false).done
    expect(code).toBe(1)
    expect(output).toMatch(/hamrah SIM refused to start:/)
    expect(output).toMatch(/18813 is his connector's/)
    expect(output).toMatch(/HAMRAH_RECORDER_FOLDER is unset/)
    expect(output).toMatch(/started without its clock/)
    expect(fs.existsSync(dataPathsOf(root).dbFile)).toBe(false)
  })

  it('refuses without its clock, even with every path its own', async () => {
    const root = tempRoot()
    const { code, output } = await start(simEnv(root, await freePort(), replay.url), false).done
    expect(code).toBe(1)
    expect(output).toMatch(/started without its clock/)
    expect(output).not.toMatch(/18813|unset/)
  })

  it('starts on its own paths with its clock, says it is SIM, and follows the replay’s clock', async () => {
    const root = tempRoot()
    const port = await freePort()
    const running = start(simEnv(root, port, replay.url), true)
    try {
      await running.ready
      const api = `http://127.0.0.1:${String(port)}`
      expect(await (await fetch(`${api}/api/health`)).json()).toMatchObject({ instance: 'SIM', data_root: root })
      const stepped = await (await fetch(`${api}/api/sim/clock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"op":"step"}' })).json() as { t: number }
      expect(stepped.t).toBe((await replay.clock()).t)
      expect((await fetch(`${api}/api/sim/browser-clock.js`)).headers.get('content-type')).toMatch(/javascript/)
      const account = (type: string): Promise<Response> => fetch(`${api}/api/accounts`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: `A ${type}`, account_type: type, broker: 'SIM Broker', currency: 'USD', opened_on: '2025-03-12', initial_balance_minor: 1_000_000 }),
      })
      expect((await account('PROP')).status).toBe(409)
      expect((await account('SIM')).status).toBe(201)
      // Telegram is off in code (D-736): a token is refused, nothing is written to secrets/, and none is ever read.
      const token = '123456789:AAHsecretSECRETsecretSECRETsecret_xyZ9'
      const saved = await fetch(`${api}/api/telegram`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, chat_id: '987654321', proxy_url: '', levels: [2, 3], language: 'en' }),
      })
      expect(saved.ok).toBe(false)
      expect(fs.existsSync(path.join(root, 'secrets')) ? fs.readdirSync(path.join(root, 'secrets')).filter((name) => name.startsWith('telegram')) : []).toEqual([])
      expect(await (await fetch(`${api}/api/telegram`)).json()).toMatchObject({ configured: false })
    } finally {
      running.child.kill()
      await running.done
    }
  })
})

describe('the simulator’s practice account (owner’s first run F2, F4; D-741)', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  interface Listed { id: string; account_type: string; mt5_account_number: number | null; name: string; opened_on: string; initial_balance_minor: number }
  const accountsOf = async (api: string): Promise<Listed[]> => (await (await fetch(`${api}/api/accounts`)).json()) as Listed[]

  it('a fresh simulator opens with one SIM account, bound to the replay’s login, on the played day', async () => {
    const root = tempRoot()
    const port = await freePort()
    const running = start(simEnv(root, port, replay.url), true)
    try {
      await running.ready
      expect(await accountsOf(`http://127.0.0.1:${String(port)}`)).toEqual([expect.objectContaining({
        name: 'Sim 10000001', account_type: 'SIM', mt5_account_number: 10_000_001, opened_on: '2025-03-12', initial_balance_minor: 1_000_000,
      })])
    } finally {
      running.child.kill()
      await running.done
    }
  })

  it('binds the one unbound SIM account he made by hand, rather than making a second', async () => {
    const root = tempRoot()
    fs.mkdirSync(root, { recursive: true })
    const db = openDb(dataPathsOf(root).dbFile)
    migrateDeliberately(db, MIGRATIONS_DIR)
    const his = createAccount(db, makeAccount({ name: '10000001', account_type: 'SIM', broker: 'SIM-Server' }))
    db.close()
    const port = await freePort()
    const running = start(simEnv(root, port, replay.url), true)
    try {
      await running.ready
      expect(await accountsOf(`http://127.0.0.1:${String(port)}`)).toEqual([expect.objectContaining({ id: his.id, name: '10000001', mt5_account_number: 10_000_001 })])
    } finally {
      running.child.kill()
      await running.done
    }
  })

  it('writes nothing when the choice is not one — two unbound SIM accounts stay as they were', async () => {
    const root = tempRoot()
    fs.mkdirSync(root, { recursive: true })
    const db = openDb(dataPathsOf(root).dbFile)
    migrateDeliberately(db, MIGRATIONS_DIR)
    const before = [createAccount(db, makeAccount({ name: 'One', account_type: 'SIM' })), createAccount(db, makeAccount({ name: 'Two', account_type: 'SIM' }))]
    db.close()
    const port = await freePort()
    const running = start(simEnv(root, port, replay.url), true)
    try {
      expect(await running.ready).toMatch(/account left as it is: it holds 2 SIM accounts/)
      expect(await accountsOf(`http://127.0.0.1:${String(port)}`)).toEqual(before.map((account): unknown => expect.objectContaining({ id: account.id, mt5_account_number: null, updated_at: account.updated_at })))
    } finally {
      running.child.kill()
      await running.done
    }
  })

  it('a replay that does not answer refuses the start, and no journal is made', async () => {
    const root = tempRoot()
    const { code, output } = await start(simEnv(root, await freePort(), `http://127.0.0.1:${String(await freePort())}`), true).done
    expect(code).not.toBe(0)
    expect(output).toMatch(/hamrah SIM refused to start: the replay at .* gave no clock/)
    expect(fs.existsSync(dataPathsOf(root).dbFile)).toBe(false)
  })

  it('the live guard measures the broker’s clock on that account at its first poll — never «not measured yet»', async () => {
    const root = tempRoot()
    const port = await freePort()
    const running = start({ ...simEnv(root, port, replay.url), HAMRAH_LIVE_GUARD: 'on' }, true)
    try {
      await running.ready
      const api = `http://127.0.0.1:${String(port)}`
      const [account] = await accountsOf(api)
      const guard = async (): Promise<unknown> =>
        ((await (await fetch(`${api}/api/live/accounts/${account?.id ?? ''}/alerts?day=2025-03-12`)).json()) as { guard: unknown }).guard
      await expect.poll(guard, { timeout: 15_000 }).toMatchObject({ state: 'watching', login: 10_000_001, broker_day: '2025-03-12' })
    } finally {
      running.child.kill()
      await running.done
    }
 }, 30_000)
})

describe('the built page', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  const PAGE = [
    '<!doctype html>', '<html lang="en">', '  <head>', '    <meta charset="UTF-8" />', '    <title>hamrah journal</title>', '  </head>',
    '  <body><div id="root"></div></body>', '</html>', '',
  ].join('\n')
  const builtClient = (): string => {
    const dir = tempRoot()
    fs.writeFileSync(path.join(dir, 'index.html'), PAGE)
    return dir
  }
  const pageOf = async (env: NodeJS.ProcessEnv, preload: boolean, port: number): Promise<string> => {
    const running = start(env, preload, ['--client', builtClient()])
    try {
      await running.ready
      return await (await fetch(`http://127.0.0.1:${String(port)}/`)).text()
    } finally {
      running.child.kill()
      await running.done
    }
  }

  it('the simulator serves it with its clock first in the head (D-735)', async () => {
    const port = await freePort()
    const html = await pageOf(simEnv(tempRoot(), port, replay.url), true, port)
    expect(html).toBe(PAGE.replace('<head>', `<head>\n    <script src="/api/sim/browser-clock.js"></script>`))
  })

  it('his journal serves it byte for byte, with no clock and no SIM route (scope-warden condition 2)', async () => {
    const port = await freePort()
    const env = { HAMRAH_INSTANCE: '', HAMRAH_DATA_ROOT: tempRoot(), PORT: String(port), HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9' }
    const running = start(env, false, ['--client', builtClient()])
    try {
      await running.ready
      expect(await (await fetch(`http://127.0.0.1:${String(port)}/`)).text()).toBe(PAGE)
      expect((await fetch(`http://127.0.0.1:${String(port)}/api/sim/clock`)).status).toBe(404)
      expect((await fetch(`http://127.0.0.1:${String(port)}/api/sim/trade`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"side":"BUY","lots_hundredths":1,"sl_scaled":0,"tp_scaled":0}' })).status).toBe(404)
      // The mechanical player (SIM-4): his journal refuses the toggle entirely — the path does not exist there.
      const player = `http://127.0.0.1:${String(port)}/api/sim/player`
      expect((await fetch(player, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"account_id":"00000000-0000-4000-8000-000000000000","day":"2026-10-06","on":true}' })).status).toBe(404)
      expect((await fetch(`${player}?account_id=00000000-0000-4000-8000-000000000000&day=2026-10-06`)).status).toBe(404)
      expect(await (await fetch(`http://127.0.0.1:${String(port)}/api/health`)).json()).toMatchObject({ instance: 'WORK' })
    } finally {
      running.child.kill()
      await running.done
    }
  })
})

describe('his journal starting', { timeout: SPAWNED_SERVER_TEST_MS }, () => {
  it('refuses a database holding a SIM account, and says why (SIM-D7)', async () => {
    const root = tempRoot()
    const { dbFile } = dataPathsOf(root)
    fs.mkdirSync(root, { recursive: true })
    const db = openDb(dbFile)
    migrateDeliberately(db, MIGRATIONS_DIR)
    createAccount(db, makeAccount({ name: 'Practice', account_type: 'SIM' }))
    db.close()
    const { code, output } = await start({ HAMRAH_INSTANCE: '', HAMRAH_DATA_ROOT: root, PORT: String(await freePort()), HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9' }, false).done
    expect(code).toBe(1)
    expect(output).toMatch(/holds 1 simulator \(SIM\) account\(s\), and his real journal never does \(SIM-D7\)/)
  })

  it('refuses the SIM clock preload outright', async () => {
    const root = tempRoot()
    const { code, output } = await start({ HAMRAH_INSTANCE: '', HAMRAH_DATA_ROOT: root, PORT: String(await freePort()), HAMRAH_CONNECTOR_URL: replay.url }, true).done
    expect(code).not.toBe(0)
    expect(output).toMatch(/only the SIM journal \(HAMRAH_INSTANCE=SIM\) may load it/)
    expect(fs.existsSync(dataPathsOf(root).dbFile)).toBe(false)
  })
})
