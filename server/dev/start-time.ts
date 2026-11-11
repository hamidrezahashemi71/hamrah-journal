import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

/**
 * **The idle server-start time, printed in `pnpm verify`'s summary — a measurement, never a gate** (the owner's ruling 2 of
 * 2026-11-11, D-957). Three starts of `server/main.ts`, spawned exactly as `main-startup.integration.test.ts` spawns one —
 * a fresh data root of its own under the OS temp folder, a port the OS gives, the connector on port 9, the guard off —
 * each timed from the spawn to the banner the tests wait for, then killed. The median goes in the summary.
 *
 * Why: a start is 80–90 % module load (`main.ts`'s graph, 720 modules on 2026-11-11), and that graph grows with every
 * feature; when it outgrew vitest's 5 s inside the integration stage, every gate of 2026-11-10 went red with no diff to
 * blame (D-957). Printed each run, the growth is seen before it bites. Since VERIFY-3b (D-958) the banner prints at
 * listen, before the journal's own graph loads, so this is spawn → listening (target ≤ 600 ms; ~1.4 s before it).
 *
 * Never his: the temp roots are this file's own (`mkdtemp`, removed when it ends), the port is one nothing holds, and a
 * start that prints no banner is killed by `spawn`'s own `timeout` — no timer of this file's (`timer-confinement.test.ts`).
 * Whatever happens here, the gate's verdict is untouched: `runVerify` catches it and says "not measured".
 */
export const START_SPAWNS = 3
/** A start that has not printed its banner by then is killed and the measurement says so. */
const GIVE_UP_MS = 60_000
/** The banner `main.ts` prints once it listens: `  app  http://127.0.0.1:…   <- open this`. */
const BANNER = /app {2}http/

export type StartTime =
  | { readonly ok: true; readonly runsMs: readonly number[] }
  | { readonly ok: false; readonly reason: string }

/** The middle value — the lower middle of an even count. Pure. */
export function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? Number.NaN
}

/** The summary's line, in the stage lines' shape. Pure. */
export function startTimeLine(result: StartTime): string {
  if (!result.ok) return `  ${'start time'.padEnd(12)} ${'not measured'.padEnd(18)}   — ${result.reason} (a measurement, never a gate)`
  const runs = result.runsMs.map((ms) => String(Math.round(ms))).join(', ')
  return `  ${'start time'.padEnd(12)} ${`${String(Math.round(medianOf(result.runsMs)))} ms`.padEnd(18)}   — median of ${String(result.runsMs.length)} idle starts of server/main.ts (${runs} ms); a measurement, never a gate`
}

function freePort(): Promise<number> {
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

/** One start: milliseconds from the spawn to the banner, or null when none came. Resolved on exit — the database is closed. */
async function oneStart(repoRoot: string, dataRoot: string): Promise<number | null> {
  fs.mkdirSync(dataRoot, { recursive: true })
  const port = await freePort()
  const started = performance.now()
  const child = spawn(process.execPath, [path.join(repoRoot, 'server', 'main.ts')], {
    cwd: repoRoot,
    env: { ...process.env, HAMRAH_DATA_ROOT: dataRoot, PORT: String(port), HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9', HAMRAH_LIVE_GUARD: 'off' },
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: GIVE_UP_MS,
  })
  let output = ''
  let banner: number | null = null
  return new Promise((resolve) => {
    const collect = (chunk: Buffer): void => {
      output += chunk.toString()
      if (banner === null && BANNER.test(output)) {
        banner = performance.now() - started
        child.kill()
      }
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    child.on('error', () => { resolve(null) })
    child.on('exit', () => { resolve(banner) })
  })
}

/** `START_SPAWNS` idle starts, one after another, each on a fresh root. Never throws: a failure is the answer. */
export async function measureIdleStart(repoRoot: string, spawns: number = START_SPAWNS): Promise<StartTime> {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-start-time-'))
  try {
    const runsMs: number[] = []
    for (let run = 1; run <= spawns; run += 1) {
      const ms = await oneStart(repoRoot, path.join(parent, String(run)))
      if (ms === null) return { ok: false, reason: `start ${String(run)} printed no banner within ${String(GIVE_UP_MS / 1000)} s` }
      runsMs.push(ms)
    }
    return { ok: true, runsMs }
  } catch (cause: unknown) {
    return { ok: false, reason: cause instanceof Error ? cause.message : String(cause) }
  } finally {
    removeOwnRoots(parent)
  }
}

/** Its own temp roots, made by `measureIdleStart` a moment before — never data/, data-e2e/ or media/ (`permanent-delete.test.ts`). */
function removeOwnRoots(parent: string): void {
  fs.rmSync(parent, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
