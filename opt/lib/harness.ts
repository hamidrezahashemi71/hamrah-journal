import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { MAX_SHARDS } from '../../server/db/e2e-root.ts'
import {
  CONNECTOR_PORT,
  DEFAULT_API_PORT,
  DEFAULT_WEB_PORT,
  JOURNAL_SERVER_PORT,
  RELEASE_TEST_PORTS,
  SIM_E2E_BASES,
  SIM_WINDOW_E2E_BASES,
} from '../../server/dev/test-ports.ts'
import { SIM_JOURNAL_PORT, SIM_REPLAY_PORT } from '../../server/sim/launch-config.ts'

/**
 * **The one place an OPT run gets its port, its journal and its environment** (OPT-0). Pure: the spawning lives in
 * `server-process.ts`; this decides only what a spawn may be given, so `opt/harness.test.ts` can pin every refusal.
 *
 * Why it exists: an OPT baseline starts real journal servers, and two defaults of `server/main.ts` point at his desk —
 * the connector (18813) and, through `%APPDATA%`, MetaTrader's Common folder, where the prep, plans, executor and notify
 * files live (the e2e run's `playwright.config.ts` env and the APPDATA lesson of VERIFY-3b). Every OPT server gets all
 * of them pointed inside its own run root, on a port that is none of his and none of a test run's.
 */
export const REPO_ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))
/** Everything an OPT run writes — git-ignored (`/opt/out/`). */
export const OPT_OUT = path.join(REPO_ROOT, 'opt', 'out')
/** The only folder an OPT server's journal may live under. */
export const RUNS_ROOT = path.join(OPT_OUT, 'runs')
/** Port 9 serves nothing on this machine: the app with no MetaTrader, as the e2e run has it (D-241). */
export const DEAD_CONNECTOR_URL = 'http://127.0.0.1:9'
/** The frozen-clock preload's instant (`frozen-clock.ts`): ISO-8601 with an offset. */
export const FROZEN_AT_VARIABLE = 'OPT_FROZEN_AT'

/** First ports of every range a test run counts up from, one per shard (`server/dev/test-ports.ts`). */
const TEST_RUN_BASES: readonly number[] = [
  DEFAULT_API_PORT,
  DEFAULT_WEB_PORT,
  ...Object.values(SIM_E2E_BASES),
  ...Object.values(SIM_WINDOW_E2E_BASES),
]

/** His: the journal, the connector, the simulator's journal and its replay. */
const HIS_PORTS: Readonly<Record<number, string>> = {
  [JOURNAL_SERVER_PORT]: "his journal's",
  [CONNECTOR_PORT]: "his MetaTrader connector's",
  [SIM_JOURNAL_PORT]: "his simulator journal's",
  [SIM_REPLAY_PORT]: "his simulator replay's",
}

/** Null when an OPT server may listen on `port`; otherwise why not. */
export function portRefusal(port: number): string | null {
  if (!Number.isInteger(port) || port < 1024 || port > 65_535) return `port ${String(port)} is not a usable port`
  const his = HIS_PORTS[port]
  if (his !== undefined) return `port ${String(port)} is ${his} — never an OPT run's`
  if (TEST_RUN_BASES.some((base) => port >= base && port < base + MAX_SHARDS)) {
    return `port ${String(port)} is in a test run's shard range — an OPT run beside a gate would take a shard's port`
  }
  if ((Object.values(RELEASE_TEST_PORTS) as number[]).includes(port)) return `port ${String(port)} is a release test's`
  return null
}

/** Strictly inside `parent` — not `parent` itself, not a sibling sharing its prefix. */
function strictlyInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, path.resolve(child))
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

/** Null when `root` may hold an OPT server's journal; otherwise why not. */
export function runRootRefusal(root: string): string | null {
  if (root.trim() === '') return 'no run root was given'
  return strictlyInside(root, RUNS_ROOT) ? null : `${root} is not under opt/out/runs/ — an OPT server only ever opens a journal of its own`
}

export interface OptRun {
  /** The run's own folder under `opt/out/runs/`; the journal is `<root>/journal`. */
  readonly root: string
  readonly port: number
  /** `off` (default) as in the e2e run; `on` arms the guard — still against the dead connector. */
  readonly guard?: 'off' | 'on'
  /** For goldens and the visual baseline: the instant `frozen-clock.ts` pins, and the zone it is read in. */
  readonly frozenAt?: string
}

export class OptRunRefused extends Error {}

/** Where each of the run's folders is — everything a WORK journal would otherwise find on his desk. */
export function runFolders(root: string): { journal: string; appData: string; exec: string; prep: string; sim: string; exports: string } {
  return {
    journal: path.join(root, 'journal'),
    appData: path.join(root, 'appdata'),
    exec: path.join(root, 'mt5-exec'),
    prep: path.join(root, 'mt5-prep'),
    sim: path.join(root, 'sim'),
    exports: path.join(root, 'exports'),
  }
}

/**
 * **The environment an OPT server (or a CLI pointed at its journal) runs with.** Every inherited `HAMRAH_*` is dropped
 * first — an instance, a recorder folder or a data root left set in the shell must not reach the run — then the run's
 * own are set. Throws `OptRunRefused` on a refused port or root, before anything could be spawned.
 */
export function optServerEnv(run: OptRun, inherited: NodeJS.ProcessEnv): Record<string, string> {
  const refusal = portRefusal(run.port) ?? runRootRefusal(run.root)
  if (refusal !== null) throw new OptRunRefused(refusal)

  const env: Record<string, string> = {}
  for (const [name, value] of Object.entries(inherited)) {
    if (value !== undefined && !name.toUpperCase().startsWith('HAMRAH_') && name !== FROZEN_AT_VARIABLE) env[name] = value
  }
  const folders = runFolders(run.root)
  Object.assign(env, {
    HAMRAH_DATA_ROOT: folders.journal,
    HAMRAH_EXPORT_ROOT: folders.exports,
    PORT: String(run.port),
    HAMRAH_WEB_PORT: String(run.port),
    HAMRAH_CONNECTOR_URL: DEAD_CONNECTOR_URL,
    APPDATA: folders.appData,
    HAMRAH_EXEC_FOLDER: folders.exec,
    HAMRAH_PREP_FOLDER: folders.prep,
    HAMRAH_SIM_ROOT: folders.sim,
    HAMRAH_SIM_CLIENT: 'none',
    // Plans close by themselves (UX-11 item 14, D-1030) — never in the fixture: its plans were written hours before its
    // frozen instant, and the pictures and goldens are of them open.
    HAMRAH_PLAN_LAPSE: 'off',
  })
  if ((run.guard ?? 'off') === 'off') env.HAMRAH_LIVE_GUARD = 'off'
  if (run.frozenAt !== undefined) {
    env[FROZEN_AT_VARIABLE] = run.frozenAt
    // The zone the fixture's day is in; his machine's own, said so a run elsewhere files the same day.
    env.TZ = 'Asia/Tehran'
  }
  return env
}

/** The instant the preload may pin, in milliseconds — or why it may not pin anything. Pure. */
export function frozenClock(env: NodeJS.ProcessEnv): { ok: true; atMs: number } | { ok: false; reason: string } {
  const root = env.HAMRAH_DATA_ROOT ?? ''
  if (!strictlyInside(root, RUNS_ROOT)) return { ok: false, reason: `HAMRAH_DATA_ROOT (${root || 'unset'}) is not under opt/out/runs/` }
  if ((env.HAMRAH_INSTANCE ?? '').trim() !== '') return { ok: false, reason: 'HAMRAH_INSTANCE is set — the simulator has a clock of its own' }
  const port = portRefusal(Number(env.PORT ?? JOURNAL_SERVER_PORT))
  if (port !== null) return { ok: false, reason: port }
  const at = env[FROZEN_AT_VARIABLE] ?? ''
  const atMs = Date.parse(at)
  if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(at) || Number.isNaN(atMs)) return { ok: false, reason: `${FROZEN_AT_VARIABLE} (${at || 'unset'}) is not an ISO instant with an offset` }
  return { ok: true, atMs }
}
