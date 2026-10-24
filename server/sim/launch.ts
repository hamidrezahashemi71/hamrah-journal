import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { DEFAULT_SIM_ROOT, launchRefusals, readSimConfig, replayConfigOf, rootRefusals, simJournalEnv, simLayout } from './launch-config.ts'
import { spawnReplay } from './replay-process.ts'

/**
 * **`pnpm sim` — the simulator: the replay connector, then a second journal pointed at it** (SIM-1 brief item 4, D-739).
 *
 * 1. Reads `<SIM root>/sim.json` (writing the default on the first run, and saying so).
 * 2. Starts the replay on its own port, playing the configured day (`sim/replay/`); a replay that refuses says why.
 * 3. Starts `node --import ./server/sim/sim-time.ts server/main.ts --client dist` with `HAMRAH_INSTANCE=SIM` and every
 *    path under the SIM root — the journal itself refuses to start if any of them is his (`simRefusals`).
 * 4. When either ends, ends the other: a journal with no replay would sit on its last clock, a replay with no journal
 *    would play to nobody.
 *
 * It never touches his journal (8787, `data/`) or his connector (18813), and runs beside them.
 */
const REPO = fileURLToPath(new URL('../..', import.meta.url))
const PRELOAD = pathToFileURL(path.join(REPO, 'server', 'sim', 'sim-time.ts')).href
const MAIN = path.join(REPO, 'server', 'main.ts')
const DIST = path.join(REPO, 'dist')

const root = process.env.HAMRAH_SIM_ROOT?.trim() || DEFAULT_SIM_ROOT
const layout = simLayout(path.resolve(root))
const refuse = (problems: readonly string[]): void => {
  if (problems.length === 0) return
  console.error(['hamrah SIM refused to start:', ...problems.map((problem) => `  - ${problem}`)].join('\n'))
  process.exit(1)
}
refuse(rootRefusals(layout.root)) // before sim.json is read, so nothing is ever written inside his data/
const { config, created } = readSimConfig(layout)
if (created) console.log(`  wrote ${layout.config} — the bar file, the day and the account are yours to change there`)
refuse(launchRefusals(layout, config, process.env)) // before a folder is made or the replay started
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error(`no built client at ${DIST} — run \`pnpm build\` first`)
  process.exit(1)
}
fs.mkdirSync(layout.exec, { recursive: true })
fs.writeFileSync(layout.replayConfig, `${JSON.stringify(replayConfigOf(config), null, 2)}\n`)

let replay: Awaited<ReturnType<typeof spawnReplay>>
try {
  replay = await spawnReplay({
    source: { config: layout.replayConfig }, recorderFolder: layout.recorder, port: config.ports.replay, execFolder: layout.exec, tokenFile: layout.tokenFile,
  })
} catch (cause: unknown) {
  console.error(cause instanceof Error ? cause.message : String(cause))
  process.exit(1)
}
replay.child.stderr?.pipe(process.stderr)
console.log(`  replay http://127.0.0.1:${String(replay.port)}   ${config.symbol.name} ${config.day} from ${config.bars}`)

const journal = spawn(process.execPath, ['--import', PRELOAD, MAIN, '--client', 'dist'], {
  cwd: REPO, env: { ...process.env, ...simJournalEnv(layout, config) }, stdio: 'inherit', windowsHide: true,
})

const endBoth = (code: number): void => {
  if (replay.child.exitCode === null) replay.child.kill()
  if (journal.exitCode === null) journal.kill()
  process.exitCode = code
}
journal.once('exit', (code) => { endBoth(code ?? 0) })
replay.child.once('exit', (code) => {
  console.error(`the replay stopped (${String(code)}); stopping the simulator's journal`)
  endBoth(1)
})
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { endBoth(0) })
