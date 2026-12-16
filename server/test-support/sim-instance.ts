import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { vi } from 'vitest'

import { spawnReplay } from '../sim/replay-process.ts'
import { exportText, SIM_ACCOUNT, type BarRow } from './bar-day.ts'
import { reserveFetchablePort } from './fetchable-port.ts'

/**
 * **A whole simulator for an integration test** (SIM-2): the replay with the EA's double and a SIM journal on it with
 * its live guard ON, started as `pnpm sim` starts them — every root a `mkdtemp`, every port the OS's, so nothing can
 * reach `data/`, 8787, 18813 or `pnpm sim`'s 8790/18823. Gold as the journal defines it; a $10,000.00 account.
 *
 * **Both ports are ones `fetch` will call** (D-1204, BATCH 10 session 4's found 1): this machine hands out low ports and
 * 6665–6669 are on the Fetch Standard's list, so a replay told `0` once took 6666 and the journal's first read of it failed
 * "bad port" — `sim-fills` and `sim-prop` red, green alone. Each port is chosen here through D-327's guard and named to
 * the child, so each child starts once. `first` lets a test offer a refused port and see it passed over.
 */
const MAIN = fileURLToPath(new URL('../main.ts', import.meta.url))
const PRELOAD = pathToFileURL(fileURLToPath(new URL('../sim/sim-time.ts', import.meta.url))).href

export interface SimInstance {
  readonly api: string
  readonly ports: { readonly replay: number; readonly journal: number }
  readonly root: string
  readonly exportRoot: string
  get<T>(route: string): Promise<T>
  send<T>(method: 'POST' | 'PUT' | 'DELETE', route: string, body?: unknown): Promise<T>
  stop(): Promise<void>
}

const exited = (child: ChildProcess): Promise<void> => new Promise((resolve) => {
  if (child.exitCode !== null) resolve()
  else child.once('exit', () => { resolve() })
})

async function json<T>(response: Response): Promise<T> {
  const text = await response.text()
  if (!response.ok) throw new Error(`${String(response.status)} ${text}`)
  // A 204 — a reopen (UX-11 item 14's simulator case) — has no body to read.
  return (text === '' ? undefined : JSON.parse(text)) as T
}

/** A free port `fetch` will call, for a child to listen on — the simulator tests' one way to take a port (D-327, D-976, D-1204). */
export const freePort = (): Promise<number> => reserveFetchablePort()

export interface FirstPorts { readonly replay?: number; readonly journal?: number }

export async function startSimInstance(rows: readonly BarRow[], day: string, offsetMinutes: number, first: FirstPorts = {}): Promise<SimInstance> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-sim-instance-'))
  const mt5 = path.join(root, 'mt5')
  const exec = path.join(mt5, 'exec')
  fs.mkdirSync(exec, { recursive: true })
  const barFile = path.join(root, 'XAUUSD_M1.csv')
  fs.writeFileSync(barFile, exportText(rows), 'ascii')
  const config = path.join(root, 'sim-replay.json')
  fs.writeFileSync(config, JSON.stringify({
    v: 1, bars: barFile, day, broker_offset_minutes: offsetMinutes, spread_points_fallback: 20, account: SIM_ACCOUNT,
    symbol: { name: 'XAUUSD', digits: 2, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000, currency_profit: 'USD', tick_value_symmetric: true },
  }))
  const journalRoot = path.join(root, 'journal')
  const replay = await spawnReplay({ source: { config }, recorderFolder: mt5, port: await reserveFetchablePort(first.replay), execFolder: exec, tokenFile: path.join(journalRoot, 'secrets', 'executor.json') })
  const port = await reserveFetchablePort(first.journal)
  const journal = spawn(process.execPath, ['--import', PRELOAD, MAIN], {
    env: {
      ...process.env, HAMRAH_INSTANCE: 'SIM', HAMRAH_DATA_ROOT: journalRoot, PORT: String(port), HAMRAH_LIVE_GUARD: 'on',
      HAMRAH_CONNECTOR_URL: `http://127.0.0.1:${String(replay.port)}`, HAMRAH_RECORDER_FOLDER: mt5, HAMRAH_EXEC_FOLDER: exec,
    },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  })
  const stop = async (): Promise<void> => {
    for (const child of [journal, replay.child]) if (child.exitCode === null) child.kill()
    await Promise.all([exited(journal), exited(replay.child)])
    fs.rmSync(root, { recursive: true, force: true })
  }
  // Ready when it says where it serves; refused when it exits first. The test's own hook timeout bounds a hang (D-386).
  try {
    await new Promise<void>((resolve, reject) => {
      let output = ''
      const collect = (chunk: Buffer): void => {
        output += chunk.toString()
        if (/ {2}app {2}http/.test(output)) resolve()
      }
      journal.stdout?.on('data', collect)
      journal.stderr?.on('data', collect)
      journal.once('exit', () => { reject(new Error(`the SIM journal did not start:\n${output}`)) })
    })
  } catch (cause: unknown) {
    await stop()
    throw cause
  }
  const api = `http://127.0.0.1:${String(port)}`
  return {
    api,
    ports: { replay: replay.port, journal: port },
    root,
    exportRoot: path.join(journalRoot, 'exports'),
    get: async <T>(route: string): Promise<T> => json<T>(await fetch(`${api}${route}`)),
    send: async <T>(method: 'POST' | 'PUT' | 'DELETE', route: string, body?: unknown): Promise<T> => json<T>(await fetch(`${api}${route}`, {
      method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? null : JSON.stringify(body),
    })),
    stop,
  }
}

/** Polls `read` until `done` holds — or fails naming `what` and the last answer read (vitest's own wait, no timer here). */
export async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, what: string, ms = 90_000): Promise<T> {
  return vi.waitFor(async () => {
    const value = await read()
    if (!done(value)) throw new Error(`${what} — never; last: ${JSON.stringify(value)}`)
    return value
  }, { timeout: ms, interval: 500 })
}

/** The account the simulator opened with (F2), gold defined from the replay's /symbol, the executor's switch on. */
export async function readyAccount(sim: SimInstance): Promise<string> {
  const [account] = await sim.get<{ id: string }[]>('/api/accounts')
  const accountId = account?.id ?? ''
  await sim.send('POST', '/api/terminal/definitions/XAUUSD')
  // «اجرای پلن از ژورنال» on — his switch in Settings → «حساب», off by default here as in his journal (E-7).
  await sim.send('PUT', `/api/live/accounts/${accountId}/exec-rules`, { executor_enabled: 1, plan_lapse_minutes: 60 })
  return accountId
}
