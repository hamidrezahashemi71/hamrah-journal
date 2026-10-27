import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { launchRefusals, readSimConfig, replayConfigOf, rootRefusals, simJournalEnv, simLayout, type SimLaunchConfig, type SimLayout } from './launch-config.ts'
import { spawnReplay } from './replay-process.ts'

/**
 * **The simulator's engine: the replay connector, then a second journal pointed at it** (SIM-1 brief item 4, D-739),
 * moved here from `launch.ts` unchanged in what it refuses and starts, so `pnpm sim` and his journal's supervisor
 * (SIM-3, D-750) run the same steps rather than two copies of them.
 *
 * 1. Refuses a SIM root inside his `data/` — before `sim.json` is read, so nothing is ever written there. Then takes the
 *    root's lock: one engine per SIM root.
 * 2. Reads `<SIM root>/sim.json` (writing the default on the first run, and saying so).
 * 3. Refuses whatever `launchRefusals` refuses — before a folder is made or the replay started.
 * 4. Starts the replay on its own port, playing the configured day; a replay that refuses says why.
 * 5. Starts `node --import ./server/sim/sim-time.ts server/main.ts [--client dist]` with `HAMRAH_INSTANCE=SIM` and every
 *    path under the SIM root — the journal itself refuses to start if any of them is his (`simRefusals`).
 * 6. When either ends, ends the other: a journal with no replay would sit on its last clock, a replay with no journal
 *    would play to nobody.
 *
 * It never touches his journal (8787, `data/`) or his connector (18813), and runs beside them.
 */
const REPO = fileURLToPath(new URL('../..', import.meta.url))
const PRELOAD = pathToFileURL(path.join(REPO, 'server', 'sim', 'sim-time.ts')).href
const MAIN = path.join(REPO, 'server', 'main.ts')
export const SIM_DIST = path.join(REPO, 'dist')

/** Why the engine did not start: every line is a sentence for him (the launcher prints them, the supervisor shows them). */
export class SimRefused extends Error {
  readonly problems: readonly string[]

  constructor(problems: readonly string[]) {
    super(['hamrah SIM refused to start:', ...problems.map((problem) => `  - ${problem}`)].join('\n'))
    this.problems = problems
  }
}

export interface SimEngineOptions {
  readonly root: string
  readonly env: NodeJS.ProcessEnv
  /** The built client the SIM journal serves, or null for an API only (the e2e run's Vite serves the page). */
  readonly client: string | null
  readonly log?: (line: string) => void
}

export interface SimEngine {
  readonly config: SimLaunchConfig
  readonly replayPort: number
  /** Resolves with the exit code once both are gone. */
  readonly ended: Promise<number>
  end(code: number): void
}

/**
 * **One engine per SIM root** (data-integrity-reviewer, SIM-3a): two would be two journals writing one SQLite file, each on
 * its own clock. `<root>/engine.lock` holds the launcher's pid, taken with `wx` so two takers cannot both win; a lock whose
 * process is gone (a launcher killed outright) is taken over. Released when both children have ended.
 */
const LOCK_FILE = 'engine.lock'

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (cause: unknown) {
    return (cause as NodeJS.ErrnoException).code === 'EPERM'
  }
}

export function takeEngineLock(root: string, pid: number = process.pid): () => void {
  const file = path.join(root, LOCK_FILE)
  fs.mkdirSync(root, { recursive: true })
  const holder = fs.existsSync(file) ? Number(fs.readFileSync(file, 'utf8').trim()) : null
  if (holder !== null && Number.isInteger(holder) && holder > 0 && holder !== pid && alive(holder)) {
    throw new SimRefused([`another simulator (process ${String(holder)}) is already playing in ${root}; one folder plays one day at a time`])
  }
  fs.rmSync(file, { force: true })
  try {
    fs.writeFileSync(file, String(pid), { flag: 'wx' })
  } catch {
    throw new SimRefused([`another simulator took ${root} at the same moment; one folder plays one day at a time`])
  }
  return () => {
    try {
      if (fs.readFileSync(file, 'utf8').trim() === String(pid)) fs.rmSync(file, { force: true })
    } catch {
      // already gone
    }
  }
}

export async function startSimEngine(options: SimEngineOptions): Promise<SimEngine> {
  const layout = simLayout(path.resolve(options.root))
  refuseAny(rootRefusals(layout.root)) // before anything is read or written, so nothing is ever written inside his data/
  const release = takeEngineLock(layout.root)
  try {
    const engine = await startLocked(layout, options)
    void engine.ended.then(release)
    return engine
  } catch (cause: unknown) {
    release()
    throw cause
  }
}

function refuseAny(problems: readonly string[]): void {
  if (problems.length > 0) throw new SimRefused(problems)
}

async function startLocked(layout: SimLayout, { env, client, log = console.log }: SimEngineOptions): Promise<SimEngine> {
  const { config, created } = readSimConfig(layout)
  if (created) log(`  wrote ${layout.config} — the bar file, the day and the account are yours to change there`)
  refuseAny(launchRefusals(layout, config, env)) // before a folder is made or the replay started
  if (client !== null && !fs.existsSync(path.join(client, 'index.html'))) refuseAny([`no built client at ${client} — run \`pnpm build\` first`])
  fs.mkdirSync(layout.exec, { recursive: true })
  fs.writeFileSync(layout.replayConfig, `${JSON.stringify(replayConfigOf(config), null, 2)}\n`)

  let replay: { child: ChildProcess; port: number }
  try {
    replay = await spawnReplay({
      source: { config: layout.replayConfig }, recorderFolder: layout.recorder, port: config.ports.replay, execFolder: layout.exec, tokenFile: layout.tokenFile, env,
    })
  } catch (cause: unknown) {
    throw new SimRefused([cause instanceof Error ? cause.message : String(cause)])
  }
  replay.child.stderr?.pipe(process.stderr)
  log(`  replay http://127.0.0.1:${String(replay.port)}   ${config.symbol.name} ${config.day} from ${config.bars}`)

  const journal = spawn(process.execPath, ['--import', PRELOAD, MAIN, ...(client === null ? [] : ['--client', client])], {
    // Its stdin is not the launcher's: under the supervisor that is the lifeline pipe, and a journal holding it never started (seen).
    cwd: REPO, env: { ...env, ...simJournalEnv(layout, config) }, stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true,
  })

  let resolveEnded: (code: number) => void = () => undefined
  const ended = new Promise<number>((resolve) => { resolveEnded = resolve })
  // The first end says the code; the exits it causes only settle it.
  let exitCode: number | null = null
  const gone = (child: ChildProcess): boolean => child.exitCode !== null || child.signalCode !== null
  const settle = (): void => { if (gone(journal) && gone(replay.child)) resolveEnded(exitCode ?? 0) }
  const end = (code: number): void => {
    exitCode ??= code
    if (!gone(replay.child)) replay.child.kill()
    if (!gone(journal)) journal.kill()
    settle()
  }
  journal.once('exit', (code) => { end(code ?? 0) })
  replay.child.once('exit', (code) => {
    if (exitCode === null) console.error(`the replay stopped (${String(code)}); stopping the simulator's journal`)
    end(1)
  })
  return { config, replayPort: replay.port, ended, end }
}
