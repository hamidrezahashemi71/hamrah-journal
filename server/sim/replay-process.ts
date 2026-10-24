import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { ROOT } from '../../shared/source-files.ts'
import { SimClockSchema, type SimClock, type SimClockOp } from '../../shared/sim/clock.ts'

/**
 * **The replay connector, as a process the journal's side starts and drives** (SIM-1, D-728).
 *
 * `python -I sim/replay/run.py …`: the real connector's own code over a simulated terminal (HAMRAH_SIM_SPEC.md). It
 * says the port it took as one JSON line on stdout; until then nothing is served, and a replay that refuses to start
 * says why on stderr and exits — that sentence is what the caller gets. No timer waits for it (D-386): the first
 * line or the exit, whichever comes, and a test's own timeout bounds a hang.
 */
export interface ReplayProcess {
  readonly url: string
  readonly port: number
  clock(): Promise<SimClock>
  control(op: SimClockOp): Promise<SimClock>
  /** SIM-0's `setClock`, the one control the contract test needs: T = `clockUnix`, any second. */
  setClock(clockUnix: number): Promise<void>
  close(): Promise<void>
}

export type ReplaySource = { readonly tape: string } | { readonly config: string }

export interface ReplayOptions {
  readonly source: ReplaySource
  readonly recorderFolder: string
  /** 0 takes a free port. */
  readonly port?: number
  /** The SIM journal's `HAMRAH_EXEC_FOLDER` and its `secrets/executor.json` (SIM-2): without them nothing is ever sent. */
  readonly execFolder?: string
  readonly tokenFile?: string
  readonly env?: NodeJS.ProcessEnv
}

export const RUN_PY = join(ROOT, 'sim', 'replay', 'run.py')
const PINNED = join(ROOT, 'scripts', 'connector-python.txt')

/** The interpreter: `HAMRAH_SIM_PYTHON`, else the connector's pinned one (install-startup.ps1), else `python`. */
export function replayPython(env: NodeJS.ProcessEnv = process.env): string {
  const named = env.HAMRAH_SIM_PYTHON?.trim() ?? ''
  if (named !== '') return named
  const pinned = existsSync(PINNED) ? readFileSync(PINNED, 'utf8').trim() : ''
  return pinned !== '' ? pinned : 'python'
}

/** The run's arguments, in one place, so a launcher and a test start the same process. */
export function replayArgs(options: ReplayOptions): string[] {
  const source = 'tape' in options.source ? ['--tape', options.source.tape] : ['--config', options.source.config]
  const exec = options.execFolder === undefined ? [] : ['--exec-folder', options.execFolder]
  const token = options.tokenFile === undefined ? [] : ['--token-file', options.tokenFile]
  return ['-I', RUN_PY, ...source, '--recorder-folder', options.recorderFolder, '--port', String(options.port ?? 0), ...exec, ...token]
}

/** Starts the replay and resolves once it listens; rejects with its own refusal when it will not. */
export function spawnReplay(options: ReplayOptions): Promise<{ child: ChildProcess; port: number }> {
  const child = spawn(replayPython(options.env), replayArgs(options), {
    cwd: ROOT, env: options.env ?? process.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  })
  return new Promise((resolve, reject) => {
    let stdout = ''
    let stderr = ''
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk
      const line = stdout.split('\n')[0] ?? ''
      if (!stdout.includes('\n')) return
      const listening: unknown = JSON.parse(line)
      const port = typeof listening === 'object' && listening !== null && 'listening' in listening ? listening.listening : null
      if (typeof port === 'number') resolve({ child, port })
      else reject(new Error(`the replay said ${line}, not the port it listens on`))
    })
    child.stderr?.on('data', (chunk: string) => { stderr += chunk })
    child.once('error', reject)
    child.once('exit', (code) => { reject(new Error(stderr.trim() || `the replay exited with ${String(code)} before it listened`)) })
  })
}

async function readClock(response: Response): Promise<SimClock> {
  const body: unknown = await response.json()
  if (!response.ok) throw new Error(`the replay refused the clock: ${JSON.stringify(body)}`)
  return SimClockSchema.parse(body)
}

/** A replay to drive: its URL, its clock, and a `close` that waits for the process to be gone. */
export async function startReplay(options: ReplayOptions): Promise<ReplayProcess> {
  const { child, port } = await spawnReplay(options)
  const url = `http://127.0.0.1:${String(port)}`
  const exited = new Promise<void>((resolve) => { child.once('exit', () => { resolve() }) })
  const control = async (op: SimClockOp): Promise<SimClock> => readClock(await fetch(`${url}/sim/clock`, {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(op),
  }))
  return {
    url,
    port,
    clock: async () => readClock(await fetch(`${url}/sim/clock`, { redirect: 'error' })),
    control,
    setClock: async (clockUnix) => { await control({ op: 'seek', t: clockUnix }) },
    close: async () => {
      if (child.exitCode === null) child.kill()
      await exited
    },
  }
}
