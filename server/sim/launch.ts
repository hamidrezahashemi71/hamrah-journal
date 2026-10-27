import { parseArgs } from 'node:util'

import { DEFAULT_SIM_ROOT } from './launch-config.ts'
import { SIM_DIST, SimRefused, startSimEngine } from './engine.ts'

/**
 * **`pnpm sim` — the simulator: the replay connector, then a second journal pointed at it** (SIM-1 brief item 4, D-739).
 * The steps, and every refusal, are `engine.ts`'s; this is the command around them.
 *
 * - `--client <dir>|none`: the built client the SIM journal serves (default `dist/`); `none` for the e2e run, whose Vite
 *   serves the page.
 * - `--supervised`: started by his journal's supervisor (SIM-3, D-750). Its stdin is the lifeline: when it closes — he
 *   switched the simulator off, or his journal stopped for any reason — this ends the replay and the SIM journal and
 *   exits, so neither outlives the window that showed them.
 *
 * It never touches his journal (8787, `data/`) or his connector (18813), and runs beside them.
 */
const { values: flags } = parseArgs({ options: { client: { type: 'string' }, supervised: { type: 'boolean' } } })
const client = flags.client === 'none' ? null : (flags.client ?? SIM_DIST)
const root = process.env.HAMRAH_SIM_ROOT?.trim() || DEFAULT_SIM_ROOT

try {
  const engine = await startSimEngine({ root, env: process.env, client })
  if (flags.supervised === true) {
    process.stdin.on('end', () => { engine.end(0) })
    process.stdin.on('close', () => { engine.end(0) })
    process.stdin.resume()
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { engine.end(0) })
  process.exitCode = await engine.ended
  process.exit()
} catch (cause: unknown) {
  console.error(cause instanceof SimRefused ? cause.message : cause instanceof Error ? cause.message : String(cause))
  process.exit(1)
}
