import path from 'node:path'

import { LIVE_CHECKOUT_NAME, LIVE_DATA_NAME, LiveConfigRefused, NODE_IO, readLiveConfig, type LiveConfigIo } from '../db/live-config.ts'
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
  /** His journal — the folder the live checkout's `live.json` names (`hamrah-data` since the move, D-973). */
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
 * **His journal, as a release must find it — from `live.json`, never from the development root** (item 00, D-973).
 *
 * Once the cut-over is done the live checkout's `live.json` says where his journal is; a release reads it there, so the
 * move to `hamrah-data` changes nothing a release does (a malformed file, or one naming a folder without `hamrah.db`, is
 * refused by `readLiveConfig` — before anything is stopped). Only a first release, with no `live.json` yet, falls back to
 * `<dev>\data` — and never while the sibling `hamrah-data` holds a journal: a `live.json` set aside by hand would
 * otherwise make the next release write one naming the development tree's own (empty, or a stray `pnpm dev`'s) `data`.
 */
export function releaseDataRoot(devRoot: string, liveRoot: string, io: LiveConfigIo = NODE_IO): string {
  const named = readLiveConfig(liveRoot, io)
  if (named !== null) return path.resolve(named.data_root)
  const moved = path.join(path.dirname(path.resolve(devRoot)), LIVE_DATA_NAME)
  if (io.exists(path.join(moved, 'hamrah.db'))) {
    throw new LiveConfigRefused(
      `${liveRoot} has no live.json, but ${moved} holds his journal — refusing to point a release at ${path.join(path.resolve(devRoot), 'data')}. ` +
        `Put live.json back naming ${moved} — { "v": 1, "data_root": "${moved.replaceAll('\\', '\\\\')}" } — and run the release again.`,
    )
  }
  return path.join(path.resolve(devRoot), 'data')
}

/**
 * His layout. The children's environment drops `HAMRAH_DATA_ROOT` and `PORT`: everything a release starts or migrates is
 * his journal, so a variable left set in his shell from some test must not send it elsewhere (D-196) — the journal
 * started from here would inherit it through `wscript`.
 */
export function releaseLayout(devRoot: string, env: NodeJS.ProcessEnv, io: LiveConfigIo = NODE_IO): ReleaseLayout {
  const childEnv: NodeJS.ProcessEnv = { ...env }
  delete childEnv.HAMRAH_DATA_ROOT
  delete childEnv.PORT
  const liveRoot = liveRootOf(devRoot)
  return {
    devRoot: path.resolve(devRoot),
    liveRoot,
    dataRoot: releaseDataRoot(devRoot, liveRoot, io),
    historyFile: path.join(path.resolve(devRoot), 'node_modules', '.cache', 'hamrah-verify', 'history.jsonl'),
    journalPort: JOURNAL_SERVER_PORT,
    connectorUrl: DEFAULT_CONNECTOR_URL,
    simRoot: env.HAMRAH_SIM_ROOT?.trim() || DEFAULT_SIM_ROOT,
    stopPorts: [JOURNAL_SERVER_PORT, Number(new URL(DEFAULT_CONNECTOR_URL).port)],
    childEnv,
  }
}
