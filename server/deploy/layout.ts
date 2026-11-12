import path from 'node:path'

import { LIVE_CHECKOUT_NAME } from '../db/live-config.ts'
import { DEFAULT_CONNECTOR_URL } from '../terminal/connector.ts'
import { JOURNAL_SERVER_PORT } from '../http/listen.ts'
import { DEFAULT_SIM_ROOT } from '../sim/launch-config.ts'

/**
 * **Where a release reads and writes** (DEPLOY-1, D-971) — every path and port `scripts\release.ps1` acts on, in one
 * value, so the scratch release test hands its own and nothing in the release can reach his by accident.
 *
 * **The live checkout is the development tree's sibling `hamrah-live`, always.** Not a setting: the defaults that point
 * beside the repository — `../journal-exports`, `../hamrah-sim`, `../sp2l_v2_mini` — resolve to the same folders from
 * either checkout only because the two are siblings, and `install-startup.ps1` finds it by the same rule.
 */
export { LIVE_CHECKOUT_NAME, samePath } from '../db/live-config.ts'

export function liveRootOf(devRoot: string): string {
  return path.join(path.dirname(path.resolve(devRoot)), LIVE_CHECKOUT_NAME)
}

export interface ReleaseLayout {
  /** The development tree: the repository the release reads commits, and the gate's record, from. */
  readonly devRoot: string
  readonly liveRoot: string
  /** His journal — the one folder both checkouts name (`live.json`). */
  readonly dataRoot: string
  /** `pnpm verify`'s record of every run (`server/dev/verify-history.ts`). */
  readonly historyFile: string
  readonly journalPort: number
  readonly connectorUrl: string
  readonly simRoot: string
  /** What must be free after the stop before anything is checked out: his journal's port and the connector's. */
  readonly stopPorts: readonly number[]
  /** The environment the release's children (db:migrate, the start) run with. */
  readonly childEnv: NodeJS.ProcessEnv
}

/**
 * His layout. The children's environment drops `HAMRAH_DATA_ROOT` and `PORT`: everything a release starts or migrates is
 * his journal, so a variable left set in his shell from some test must not send it elsewhere (D-196) — the journal
 * started from here would inherit it through `wscript`.
 */
export function releaseLayout(devRoot: string, env: NodeJS.ProcessEnv): ReleaseLayout {
  const childEnv: NodeJS.ProcessEnv = { ...env }
  delete childEnv.HAMRAH_DATA_ROOT
  delete childEnv.PORT
  return {
    devRoot: path.resolve(devRoot),
    liveRoot: liveRootOf(devRoot),
    dataRoot: path.join(path.resolve(devRoot), 'data'),
    historyFile: path.join(path.resolve(devRoot), 'node_modules', '.cache', 'hamrah-verify', 'history.jsonl'),
    journalPort: JOURNAL_SERVER_PORT,
    connectorUrl: DEFAULT_CONNECTOR_URL,
    simRoot: env.HAMRAH_SIM_ROOT?.trim() || DEFAULT_SIM_ROOT,
    stopPorts: [JOURNAL_SERVER_PORT, Number(new URL(DEFAULT_CONNECTOR_URL).port)],
    childEnv,
  }
}
