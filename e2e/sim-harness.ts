import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { E2E_DATA_ROOT, MAX_SHARDS } from '../server/db/e2e-root.ts'
import { currentRun, DEFAULT_API_PORT, simShardPorts, testShard } from '../server/dev/test-ports.ts'
import { spawnReplay } from '../server/sim/replay-process.ts'
import { exportText, type BarRow } from '../server/test-support/bar-day.ts'

/**
 * **This shard's simulator, for `sim.spec.ts`** (SIM-1, D-739): a replay playing a written bar file, a SIM journal
 * started as `pnpm sim` starts it — the clock preload, `HAMRAH_INSTANCE=SIM`, every path its own — with its live guard
 * ON, and Vite in front of it with the SIM page's clock (`vite.sim.config.ts`). Ports from `simShardPorts`, never his
 * or another shard's; the journal under this shard's own root, removed before it starts (only there — refused
 * anywhere outside `data-e2e/`).
 */
const REPO = fileURLToPath(new URL('..', import.meta.url))
const PRELOAD = pathToFileURL(path.join(REPO, 'server', 'sim', 'sim-time.ts')).href
const VITE = path.join(REPO, 'node_modules', 'vite', 'bin', 'vite.js')

export interface Simulator {
  readonly web: string
  readonly replayUrl: string
  readonly login: number
  /** The SIM journal's own data root — under this shard's `data-e2e/` root, never his (PLAN-3's seeded answer). */
  readonly journalRoot: string
  stop(): Promise<void>
}

export const SIM_LOGIN = 10_000_001
/** Wednesday 12 March 2025 — winter, so FeneFX's clock is UTC+2. */
export const SIM_DAY = '2025-03-12'
/** Thursday, the next day (SIM-2): «روز بعد» lands on it — a day the first test's mood has not ended (R29). */
export const SIM_NEXT_DAY = '2025-03-13'
const OFFSET_MINUTES = 120

/** Four hours of bars from 01:05 on each day, gently moving, every minute present — sim-one-window.spec.ts plays them too. */
export function simBars(): BarRow[] {
  return [SIM_DAY, SIM_NEXT_DAY].flatMap((day) => {
    const first = Date.parse(`${day}T01:05:00Z`) / 1000
    return Array.from({ length: 240 }, (_unused, minute): BarRow => {
      const open = 290_000 + (minute % 20) * 10
      return { time: first + minute * 60, open, high: open + 60, low: open - 40, close: open + 10, spread: 16 }
    })
  })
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

export async function startSimulator(): Promise<Simulator> {
  const shard = testShard(currentRun().api - DEFAULT_API_PORT + 1, MAX_SHARDS)
  const ports = simShardPorts(shard)
  const root = ports.dataRoot
  if (!path.resolve(root).startsWith(`${E2E_DATA_ROOT}${path.sep}`)) throw new Error(`${root} is not under data-e2e/`)
  fs.rmSync(root, { recursive: true, force: true })
  fs.mkdirSync(path.join(root, 'mt5', 'exec'), { recursive: true })

  const barFile = path.join(root, 'XAUUSD_M1.csv')
  fs.writeFileSync(barFile, exportText(simBars()), 'ascii')
  const config = path.join(root, 'sim-replay.json')
  fs.writeFileSync(config, JSON.stringify({
    v: 1, bars: barFile, day: SIM_DAY, broker_offset_minutes: OFFSET_MINUTES, spread_points_fallback: 20,
    account: { number: SIM_LOGIN, server: 'SIM-Server', company: 'SIM Broker', currency: 'USD', balance_minor: 1_000_000 },
    symbol: { name: 'XAUUSD', digits: 2, value_per_unit_minor: 10_000, contract_value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, max_lot: 10_000, currency_profit: 'USD', tick_value_symmetric: true },
  }))

  const replay = await spawnReplay({
    source: { config }, recorderFolder: path.join(root, 'mt5'), port: ports.replay,
    execFolder: path.join(root, 'mt5', 'exec'), tokenFile: path.join(root, 'journal', 'secrets', 'executor.json'),
  })
  const replayUrl = `http://127.0.0.1:${String(ports.replay)}`
  const journal = spawn(process.execPath, ['--import', PRELOAD, path.join(REPO, 'server', 'main.ts')], {
    cwd: REPO, stdio: 'ignore', windowsHide: true,
    env: {
      ...process.env, HAMRAH_INSTANCE: 'SIM', HAMRAH_DATA_ROOT: path.join(root, 'journal'), PORT: String(ports.api),
      HAMRAH_WEB_PORT: String(ports.web), HAMRAH_CONNECTOR_URL: replayUrl, HAMRAH_LIVE_GUARD: '',
      HAMRAH_RECORDER_FOLDER: path.join(root, 'mt5'), HAMRAH_EXEC_FOLDER: path.join(root, 'mt5', 'exec'),
    },
  })
  const vite = spawn(process.execPath, [VITE, '--config', 'vite.sim.config.ts'], {
    cwd: REPO, stdio: 'ignore', windowsHide: true, env: { ...process.env, PORT: String(ports.api), HAMRAH_WEB_PORT: String(ports.web) },
  })
  const web = `http://127.0.0.1:${String(ports.web)}`
  const stop = async (): Promise<void> => {
    for (const child of [vite, journal, replay.child]) if (child.exitCode === null) child.kill()
    await Promise.all([vite, journal, replay.child].map(exited))
  }
  try {
    await until(async () => (await fetch(`http://127.0.0.1:${String(ports.api)}/api/health`)).ok, 'the SIM journal')
    await until(async () => (await fetch(`${web}/`)).ok, "the SIM journal's Vite")
  } catch (cause: unknown) {
    await stop()
    throw cause
  }
  return { web, replayUrl, login: SIM_LOGIN, journalRoot: path.join(root, 'journal'), stop }
}
