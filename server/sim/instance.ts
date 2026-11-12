import path from 'node:path'

import type { JournalInstance } from '../../shared/sim/instance.ts'
import { realOf, within } from '../db/e2e-root.ts'
import { DEFAULT_DATA_ROOT, servedJournalRootsHere } from '../db/paths.ts'
import { EXEC_FOLDER_ENV } from '../executor/exec-files.ts'
import { JOURNAL_SERVER_PORT } from '../http/listen.ts'
import { RECORDER_FOLDER_ENV } from '../live/notify-files.ts'

/**
 * **Which journal this process is: his real one (WORK) or the simulator's (SIM)** (SIM-1, HAMRAH_SIM_SPEC.md §5, D-734).
 *
 * `HAMRAH_INSTANCE=SIM` is set by `pnpm sim` and by nothing else; unset is WORK, so every way WORK starts today is
 * unchanged. Any other value is refused rather than read as WORK — a typo must not start a simulator as his journal.
 */
export type Instance = JournalInstance
export const INSTANCE_ENV = 'HAMRAH_INSTANCE'

export class InstanceRefused extends Error {}

export function instanceOf(env: NodeJS.ProcessEnv): Instance {
  const named = env[INSTANCE_ENV]?.trim() ?? ''
  if (named === '') return 'WORK'
  if (named === 'SIM') return 'SIM'
  throw new InstanceRefused(`${INSTANCE_ENV}=${named} names no journal: it is SIM, or unset for his own`)
}

/** The real connector's port — what `test-ports.ts` keeps every test run off, for the same reason. */
export const REAL_CONNECTOR_PORT = 18813

/** MetaTrader's Common folder, where his real recorder and executor read and write. */
const commonFolder = (env: NodeJS.ProcessEnv): string | null => {
  const appData = env.APPDATA?.trim() ?? ''
  return appData === '' ? null : path.join(appData, 'MetaQuotes', 'Terminal', 'Common')
}

const isUnder = (child: string, parent: string): boolean => within(child, parent) || within(realOf(child), realOf(parent))

/**
 * **Everything that would let a SIM journal reach his real one, each in a sentence** — empty when it may start
 * (SIM-D2, SIM-D5, SIM-D6). Checked before the port is claimed or the database opened, so a refused start touches
 * nothing. The three the brief names — his data root, his executor's folder, his port — and what follows from them:
 * a connector URL that is his connector (or none, which falls back to it), and a recorder folder in MetaTrader's
 * Common folder, where his recorder reads the push queue and his executor reads requests.
 */
export function simRefusals(env: NodeJS.ProcessEnv, port: number, dataRoot: string, workDataRoot: string = DEFAULT_DATA_ROOT, served: readonly string[] = servedJournalRootsHere()): string[] {
  const found: string[] = []
  // His journal is this checkout's default root and — from the development tree — what hamrah-live serves (D-973).
  const his = [workDataRoot, ...served].find((root) => isUnder(dataRoot, root))
  if (his !== undefined) {
    found.push(`its data root ${dataRoot} is his journal's (${his}); SIM keeps its own, set HAMRAH_DATA_ROOT (SIM-D2)`)
  }
  if (port === JOURNAL_SERVER_PORT) found.push(`port ${String(JOURNAL_SERVER_PORT)} is his journal's; SIM takes its own, set PORT (SIM-D2)`)

  const connector = env.HAMRAH_CONNECTOR_URL?.trim() ?? ''
  const connectorPort = connector === '' ? null : URL.parse(connector)?.port ?? null
  if (connector === '') found.push(`HAMRAH_CONNECTOR_URL is unset, which is his MetaTrader connector; SIM reads the replay (SIM-D5)`)
  else if (connectorPort === null || connectorPort === '' || Number(connectorPort) === REAL_CONNECTOR_PORT) {
    found.push(`HAMRAH_CONNECTOR_URL ${connector} is not the replay's own port — ${String(REAL_CONNECTOR_PORT)} is his connector's (SIM-D5)`)
  }

  const common = commonFolder(env)
  if (common === null) {
    found.push("APPDATA is unset, so MetaTrader's Common folder cannot be told apart from SIM's own; start it from his own session (SIM-D6)")
  }
  for (const [name, what] of [[RECORDER_FOLDER_ENV, 'recorder folder'], [EXEC_FOLDER_ENV, 'executor folder']] as const) {
    const folder = env[name]?.trim() ?? ''
    if (folder === '') found.push(`${name} is unset, so its ${what} would be MetaTrader's Common folder; SIM keeps its own (SIM-D6)`)
    else if (common !== null && isUnder(folder, common)) {
      found.push(`its ${what} ${folder} is inside MetaTrader's Common folder, where his real recorder and executor read (SIM-D6)`)
    }
  }
  return found
}
