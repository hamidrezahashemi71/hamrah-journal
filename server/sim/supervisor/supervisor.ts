import { spawn, type ChildProcess } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { SIM_HEARTBEAT_DEADLINE_MS, type SimEngineState, type SimEngineStatus, type SimSettings } from '../../../shared/sim/engine.ts'
import { realOf } from '../../db/e2e-root.ts'
import { DEFAULT_DATA_ROOT } from '../../db/paths.ts'
import { DEFAULT_SIM_ROOT, rootRefusals, simLayout, type SimLayout } from '../launch-config.ts'
import { simEngineEnv } from './engine-env.ts'
import { createDayControl, type DayControl } from './day-control.ts'
import { createDayLister, type DayLister } from './days.ts'
import { createHandOver } from './hand-over.ts'
import { barsFound, currentSimConfig, settingsOf, writeSimSettings } from './settings.ts'

/**
 * **His journal starts the simulator, shows it, and ends it — one child process, nothing else** (SIM-3 item 1, D-750).
 *
 * The child is `node server/sim/launch.ts --supervised`: the very command `pnpm sim` runs, so every refusal SIM-1 put
 * in front of the engine (`rootRefusals`, `launchRefusals`, `simRefusals`, the replay's guard) is the same code here,
 * not a copy. What this adds is only the window's side of it:
 *
 * - **Its environment is an allow-list** (`engine-env.ts`): nothing of his journal's reaches it.
 * - **Two refusals of its own, before anything starts**: a SIM root inside the journal this process writes, and a
 *   test's journal (any `HAMRAH_DATA_ROOT`) starting his own simulator folder.
 * - **Ended by its stdin.** Closing the pipe is the stop; the launcher then ends the replay and the SIM journal. When
 *   his journal itself ends, for whatever reason, the pipe closes with it — so no simulator outlives it. Only if the
 *   launcher has not gone in `STOP_GRACE_MS` is its whole tree killed (`taskkill /T`, so no replay is left behind).
 * - **And by silence** (D-751): the window says it is open every `SIM_HEARTBEAT_MS`; `SIM_HEARTBEAT_DEADLINE_MS`
 *   without a word stops the engine. One timer, re-armed by each word, `unref`'d — never a poll.
 * - **"Running" is what the SIM journal says of itself**: its `/api/health` must answer `instance: SIM` with this
 *   root's journal as its data root before the page is shown. Something else on its port is never framed.
 * - **Before it is shown, his trade-proved definitions of the played symbol are handed over** once per start
 *   (`hand-over.ts`, UX-7 item 9, D-841); a failure is reported and the start goes on.
 */
const LAUNCH = fileURLToPath(new URL('../launch.ts', import.meta.url))
export const STOP_GRACE_MS = 10_000
const HEALTH_TIMEOUT_MS = 2_000

export interface SupervisorOptions {
  readonly root: string
  /** The journal this process writes (`DATA_ROOT`): a SIM root inside it is refused. */
  readonly workDataRoot: string
  readonly env: NodeJS.ProcessEnv
  /** What the launcher's `--client` gets: a built folder, or `none` (the e2e run's Vite serves the page). */
  readonly client: string
  readonly deadlineMs?: number
  /** The days a bar file holds (`days.ts`); the replay's own reading by default. */
  readonly listDays?: DayLister
  /** A test's SIM page (`test-page.ts`): the frame's origin while running. Null or absent: the SIM journal's own. */
  readonly page?: string | null
  /** His journal's MANUAL rows of a symbol, newest first (D-841). Absent: nothing is handed over. */
  readonly provedDefinitions?: (symbol: string) => readonly Instrument[]
  readonly report?: (cause: unknown) => void
}

/** The engine's lifecycle, and the day picker's side (`day-control.ts`). */
export interface SimSupervisor extends DayControl {
  status(): Promise<SimEngineStatus>
  start(): Promise<SimEngineStatus>
  stop(): Promise<void>
  heartbeat(): void
  /** Writes his settings; a running engine is restarted on them. */
  saveSettings(settings: SimSettings): Promise<SimEngineStatus>
  readonly layout: SimLayout
}

const samePath = (a: string, b: string): boolean => {
  const norm = (p: string): string => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p))
  return norm(a) === norm(b)
}

/** The sentences the launcher refused with: its `  - …` lines, else its last words. */
export function refusalLines(stderr: string): string[] {
  const lines = stderr.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim() !== '')
  const listed = lines.filter((line) => line.startsWith('  - ')).map((line) => line.slice(4))
  return listed.length > 0 ? listed : lines.slice(-3)
}

/** A `/api/health` answer from the SIM journal on this root — and from nothing else that might hold its port. */
export function isOurJournal(health: unknown, journalRoot: string): boolean {
  if (typeof health !== 'object' || health === null) return false
  const { instance, data_root: dataRoot } = health as { instance?: unknown; data_root?: unknown }
  return instance === 'SIM' && typeof dataRoot === 'string' && samePath(dataRoot, journalRoot)
}

export function supervisorRefusals({ root, workDataRoot, served }: Pick<SupervisorOptions, 'root' | 'workDataRoot'> & { readonly served?: readonly string[] }): string[] {
  // His `data/` and what hamrah-live serves (as `pnpm sim` refuses, D-973), and the journal this process writes, which a test points elsewhere.
  const roots = new Set([...rootRefusals(root, DEFAULT_DATA_ROOT, served), ...rootRefusals(root, workDataRoot, served)])
  const hisSimRoot = samePath(root, DEFAULT_SIM_ROOT) || samePath(realOf(root), realOf(DEFAULT_SIM_ROOT))
  if (!samePath(workDataRoot, DEFAULT_DATA_ROOT) && hisSimRoot) {
    roots.add(`a test journal (${workDataRoot}) never starts his own simulator folder ${root}; give it HAMRAH_SIM_ROOT`)
  }
  return [...roots]
}

function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return
  if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
  else child.kill('SIGKILL')
}

export function createSimSupervisor(options: SupervisorOptions): SimSupervisor {
  const layout = simLayout(path.resolve(options.root))
  const deadlineMs = options.deadlineMs ?? SIM_HEARTBEAT_DEADLINE_MS
  let state: SimEngineState = 'stopped'
  let refusals: string[] = []
  let child: ChildProcess | null = null
  let exited: Promise<void> = Promise.resolve()
  let deadline: NodeJS.Timeout | null = null
  /** Set by stop: an end it asked for is a stop, whatever the launcher's exit code. */
  let stopping = false
  /**
   * The SIM journal's port as the engine was started on it — never re-read from `sim.json` while it runs, so an edit to
   * the file can never point the frame at his journal's 8787 (data-integrity-reviewer, SIM-3a).
   */
  let journalPort: number | null = null
  /** This start's hand-over of his definitions (D-841): awaited before the first `running`. */
  const handOver = options.provedDefinitions === undefined ? null : createHandOver({ layout, read: options.provedDefinitions, report: options.report ?? console.error })

  const pageUrl = (): string | null => (journalPort === null ? null : (options.page ?? `http://127.0.0.1:${String(journalPort)}`))

  const answersAsOurs = async (): Promise<boolean> => {
    const page = pageUrl()
    if (page === null) return false
    try {
      const response = await fetch(`${page}/api/health`, { redirect: 'error', signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) })
      if (!response.ok) return false
      return isOurJournal(await response.json(), layout.journal)
    } catch {
      return false
    }
  }

  const status = async (): Promise<SimEngineStatus> => {
    // Asked on every read while it is on, not once: whatever holds its port must still be the SIM journal on this root.
    if (state === 'starting' || state === 'running') {
      // A stop, a crash or the next start while this read waits is never overwritten by it (data-integrity-reviewer, UX-7).
      const [mine, port] = [child, journalPort]
      const ours = await answersAsOurs()
      if (ours && port !== null && child === mine) await handOver?.once(port)
      if (child === mine) state = ours ? 'running' : 'starting'
    }
    let settings: SimSettings | null = null
    let found = false
    let day: string | null = null
    let hidden = false
    try {
      const config = currentSimConfig(layout)
      settings = settingsOf(config)
      found = barsFound(config)
      hidden = config.hide_dates
      day = hidden ? null : config.day
    } catch (cause: unknown) {
      if (state !== 'running' && state !== 'starting') refusals = [cause instanceof Error ? cause.message : String(cause)]
    }
    return { state, page_url: state === 'running' ? pageUrl() : null, refusals, settings, bars_found: found, day, hidden }
  }

  const disarm = (): void => {
    if (deadline !== null) clearTimeout(deadline)
    deadline = null
  }

  const stop = async (): Promise<void> => {
    disarm()
    const running = child
    if (running === null) return
    stopping = true
    running.stdin?.end()
    const grace = setTimeout(() => { killTree(running) }, STOP_GRACE_MS)
    grace.unref()
    await exited
    clearTimeout(grace)
  }

  const heartbeat = (): void => {
    if (child === null) return
    disarm()
    deadline = setTimeout(() => { void stop() }, deadlineMs)
    deadline.unref()
  }

  const start = async (): Promise<SimEngineStatus> => {
    if (child !== null) return status()
    const refused = supervisorRefusals({ root: layout.root, workDataRoot: options.workDataRoot })
    if (refused.length > 0) {
      state = 'refused'
      refusals = refused
      return status()
    }
    try {
      journalPort = currentSimConfig(layout).ports.journal
    } catch (cause: unknown) {
      state = 'refused'
      refusals = [cause instanceof Error ? cause.message : String(cause)]
      return status()
    }
    state = 'starting'
    refusals = []
    const launched = spawn(process.execPath, [LAUNCH, '--supervised', '--client', options.client], {
      env: { ...simEngineEnv(options.env), HAMRAH_SIM_ROOT: layout.root }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
    })
    child = launched
    let stderr = ''
    launched.stdout?.pipe(process.stdout) // drained into his journal's log: a full pipe would stall the SIM journal
    launched.stderr?.setEncoding('utf8')
    launched.stderr?.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-16_384); process.stderr.write(chunk) })
    launched.once('error', (cause) => { stderr += `\n${cause.message}` })
    exited = new Promise((resolve) => {
      launched.once('close', (code) => {
        child = null
        journalPort = null
        handOver?.reset()
        disarm()
        state = stopping || code === 0 ? 'stopped' : 'refused'
        stopping = false
        refusals = state === 'refused' ? refusalLines(stderr) : []
        resolve()
      })
    })
    heartbeat()
    return status()
  }

  const saveSettings = async (settings: SimSettings): Promise<SimEngineStatus> => {
    const refused = supervisorRefusals({ root: layout.root, workDataRoot: options.workDataRoot })
    if (refused.length > 0) throw new Error(refused.join('; '))
    const wasOn = child !== null
    writeSimSettings(layout, settings)
    if (!wasOn) return status()
    await stop()
    return start()
  }

  const dayControl = createDayControl({
    layout, refusals: () => supervisorRefusals({ root: layout.root, workDataRoot: options.workDataRoot }),
    listDays: options.listDays ?? createDayLister(simEngineEnv(options.env)), running: () => child !== null, stop, start,
  })

  return { status, start, stop, heartbeat, saveSettings, ...dayControl, layout }
}