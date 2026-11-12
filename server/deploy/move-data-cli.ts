import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import { LIVE_DATA_NAME } from '../db/live-config.ts'
import { JOURNAL_SERVER_PORT } from '../http/listen.ts'
import { createTerminalSource, DEFAULT_CONNECTOR_URL } from '../terminal/connector.ts'
import { getJson } from './facts.ts'
import { liveRootOf } from './layout.ts'
import { realFiles } from './move-data-files.ts'
import { gatherMoveFacts } from './move-data-facts.ts'
import type { MoveLayout } from './move-data-plan.ts'
import { moveData, type MoveEffects } from './move-data.ts'
import { commandsFor, run } from './release-cli.ts'

/**
 * **`scripts\move-data.ps1 [-Check]`, the process** (item 00, D-973) — run by him, from the development folder, when
 * flat; never by a session (CLAUDE.md rules 18 and 19). The decisions are `move-data.ts`'s; this file binds them to the
 * real commands (the release's own `commandsFor`), his connector, and Ctrl+C.
 */
const DEV_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))

/** His layout: the sibling `hamrah-live`, the sibling `hamrah-data`, his ports. */
export function moveLayoutOf(devRoot: string): MoveLayout {
  return {
    devRoot: path.resolve(devRoot),
    liveRoot: liveRootOf(devRoot),
    target: path.join(path.dirname(path.resolve(devRoot)), LIVE_DATA_NAME),
    journalPort: JOURNAL_SERVER_PORT,
    stopPorts: [JOURNAL_SERVER_PORT, Number(new URL(DEFAULT_CONNECTOR_URL).port)],
  }
}

function realEffects(env: NodeJS.ProcessEnv): MoveEffects {
  // His journal is started with this environment: a scratch root or port left in his shell must not follow it (D-196).
  const childEnv: NodeJS.ProcessEnv = { ...env }
  delete childEnv.HAMRAH_DATA_ROOT
  delete childEnv.PORT
  let interrupted = false
  const mark = (): void => { interrupted = true }
  process.on('SIGINT', mark) // Ctrl+C — the put-back runs at the next step, rather than leaving both stopped half way
  process.on('SIGHUP', mark) // the console window closing
  return {
    stop: async (live) => { await run(commandsFor(live).stop, childEnv) },
    start: async (live) => { await run(commandsFor(live).start, childEnv) },
    connectorOk: async () => (await getJson(`${DEFAULT_CONNECTOR_URL}/health`) as { ok?: unknown } | null)?.ok === true,
    interrupted: () => interrupted,
    now: () => new Date(),
  }
}

export async function main(argv: readonly string[]): Promise<number> {
  let check: boolean
  try {
    check = parseArgs({ args: [...argv], options: { check: { type: 'boolean' } }, strict: true }).values.check === true
  } catch (cause: unknown) {
    console.error(`${cause instanceof Error ? cause.message : String(cause)}\nusage: scripts\\move-data.ps1 [-Check]`)
    return 1
  }
  const layout = moveLayoutOf(DEV_ROOT)
  const gather = () => gatherMoveFacts(layout, { terminal: () => createTerminalSource(DEFAULT_CONNECTOR_URL).read(), now: new Date() })
  return moveData({ check }, layout, gather, realEffects(process.env), realFiles(), (line) => { console.log(line) })
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2))
}
