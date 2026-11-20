import { E2E_DATA_ROOT, e2eShardRoot, MAX_SHARDS } from '../db/e2e-root.ts'
import path from 'node:path'

import { resolveDataRoot } from '../db/paths.ts'

/**
 * **Every port and journal a test run is allowed to use, and the arithmetic that keeps it off his.**
 *
 * The e2e suite runs as several independent Playwright processes, each a whole `playwright test
 * --shard=i/N` with its own `webServer`. Serial inside a shard, parallel between them: that is
 * deliberate, and it is why nothing about the suite's own ordering changed when this landed. What each
 * shard needs is a journal and two ports nobody else has.
 *
 * ## Why the numbers live in one file with a test
 *
 * On 2026-10-07 the journal server and the connector were killed twice inside `pnpm verify` runs, and
 * migration 0012 then applied itself to the real journal (D-290's correction, D-291). The *immediate*
 * cause was a remedy — `install-startup.ps1 -Stop`, run on the belief that a test run needed port 8787
 * — and the belief was simply wrong: the suite has had its own API port since D-070.
 *
 * So the fix is not another note saying "verify is safe to run". It is that the ports a run may use are
 * computed in one place, and `test-ports.test.ts` asserts that **no shard, at any shard count this
 * permits, can ever land on 8787 or 18813, or on a journal outside `data-e2e/`.** Change
 * `DEFAULT_API_PORT` to 8787 and that test goes red before anything else does. The impossibility is
 * asserted rather than documented, which is §7's standing rule about a harness's own assumptions.
 *
 * **Nothing here stops, signals or probes the owner's services.** `server/dev/preflight.ts` reports
 * them and leaves them alone.
 */

/** His journal server (D-195), from the one place that owns the number. Never ours. */
export { JOURNAL_SERVER_PORT } from '../http/listen.ts'

/** His MetaTrader connector (D-241). The e2e run points at a dead port instead, never at this. */
export const CONNECTOR_PORT = 18813

/** Shard 1's ports. Later shards count up from these, one per shard. */
export const DEFAULT_WEB_PORT = 5173
export const DEFAULT_API_PORT = 8799

/**
 * Four, measured on his 16-core machine (VERIFY-2, D-771): 4 shards 1227 s, 6 shards 1237 s, 8 shards 1470 s and red with
 * timeouts — the suite is CPU-bound (100% throughout), so more shards only split the same cores. `--shards=N` overrides
 * it; `MAX_SHARDS` caps it.
 */
export const DEFAULT_SHARDS = 4

export interface TestShard {
  /** 1-based, matching Playwright's own `--shard=i/N`. */
  readonly index: number
  readonly total: number
  /** Vite, which the browser talks to. */
  readonly web: number
  /** The Hono API, which Vite proxies to. */
  readonly api: number
  readonly dataRoot: string
}

export function testShard(index: number, total: number = DEFAULT_SHARDS): TestShard {
  if (!Number.isInteger(total) || total < 1 || total > MAX_SHARDS) {
    throw new RangeError(`a run needs between 1 and ${String(MAX_SHARDS)} shards, not ${String(total)}`)
  }
  if (!Number.isInteger(index) || index < 1 || index > total) {
    throw new RangeError(`shard ${String(index)} is not one of ${String(total)}`)
  }

  return {
    index,
    total,
    web: DEFAULT_WEB_PORT + index - 1,
    api: DEFAULT_API_PORT + index - 1,
    // The folder shape — and the refusal that protects it — belong to e2e-root.ts (D-199, D-202).
    dataRoot: e2eShardRoot(index),
  }
}

/**
 * **A shard's simulator, for the one SIM spec** (SIM-1, D-739): its replay, its SIM journal and that journal's Vite, on
 * ports counted up per shard from bases no other run uses — not his 8787 or 18813, not `pnpm sim`'s 8790 or 18823, not
 * any shard's own — and its journal under the shard's own root, so the e2e reset that empties the shard empties it too.
 */
export const SIM_E2E_BASES = { api: 8830, web: 5190, replay: 18830 } as const

export function simShardPorts(shard: TestShard): { api: number; web: number; replay: number; dataRoot: string } {
  return {
    api: SIM_E2E_BASES.api + shard.index - 1,
    web: SIM_E2E_BASES.web + shard.index - 1,
    replay: SIM_E2E_BASES.replay + shard.index - 1,
    dataRoot: path.join(shard.dataRoot, 'sim'),
  }
}

/**
 * **A shard's simulator started by its own WORK journal, for `sim-one-window.spec.ts`** (SIM-3c): the SIM journal and
 * replay the supervisor starts from `sim.json`, and the Vite the frame shows — bases of their own, again none of his,
 * `pnpm sim`'s, any shard's or SIM-1's spec's. Its root is a **sibling** of the shard's journal, never inside it: the
 * supervisor refuses a SIM root inside the journal it runs beside (`rootRefusals`), and the spec hashes that journal.
 */
export const SIM_WINDOW_E2E_BASES = { journal: 8840, web: 5200, replay: 18840 } as const

/**
 * **The scratch release's two ports** (DEPLOY-1, D-971; `server/deploy/release.integration.test.ts`): its journal is
 * stopped and started again on ONE port through the whole file, as his 8787 is by a release — so it must be a port no
 * other test can be handed while it is down. This machine's dynamic range is 1024–15000 (`netsh int ipv4 show
 * dynamicport tcp`), where any `listen(0)` may land, and under the integration stage one did (a raw server accepted
 * and never answered: 2 s health timeouts). These sit above it, beside the other fixed test bases — none of them his,
 * `pnpm sim`'s, any shard's, or either SIM spec's. **`move`** is the scratch data move's (item 00, D-973;
 * `server/deploy/move-data.integration.test.ts`), stopped and started the same way, in a worker of its own.
 */
export const RELEASE_TEST_PORTS = { journal: 18850, devTree: 18851, move: 18852 } as const

export function simWindowPorts(shard: TestShard): { journal: number; web: number; replay: number; root: string } {
  return {
    journal: SIM_WINDOW_E2E_BASES.journal + shard.index - 1,
    web: SIM_WINDOW_E2E_BASES.web + shard.index - 1,
    replay: SIM_WINDOW_E2E_BASES.replay + shard.index - 1,
    root: path.join(E2E_DATA_ROOT, `sim-s${String(shard.index)}`),
  }
}

/**
 * **A shard's raw-core journal, for `e2e/raw-core.spec.ts`** (MOD-0, D-1056): a WORK journal with every module off and
 * no pack, and the Vite in front of it — bases of their own, none of his, `pnpm sim`'s, any shard's or either SIM spec's.
 * Its journal sits inside the shard's own root, so the reset that empties the shard empties it.
 */
export const RAW_CORE_E2E_BASES = { api: 8860, web: 5210 } as const

export function rawCorePorts(shard: TestShard): { api: number; web: number; dataRoot: string } {
  return {
    api: RAW_CORE_E2E_BASES.api + shard.index - 1,
    web: RAW_CORE_E2E_BASES.web + shard.index - 1,
    dataRoot: path.join(shard.dataRoot, 'raw-core'),
  }
}

export function testShards(total: number = DEFAULT_SHARDS): TestShard[] {
  return Array.from({ length: total }, (_unused, offset) => testShard(offset + 1, total))
}

/**
 * What a shard hands its `webServer`. `PORT` is the name both `server/main.ts` and `vite.config.ts`
 * already read (D-070), so the API and the proxy in front of it cannot disagree about where it is.
 */
export function shardEnv(shard: TestShard): Record<string, string> {
  return {
    PORT: String(shard.api),
    HAMRAH_WEB_PORT: String(shard.web),
    HAMRAH_DATA_ROOT: shard.dataRoot,
  }
}

export interface CurrentRun {
  readonly api: number
  readonly web: number
  readonly dataRoot: string
}

/**
 * **What *this* process was told to use** — the launcher's environment, or shard 1 of 1 if nothing set
 * it, which is what a bare `pnpm test:e2e:one` gets.
 *
 * The data root goes through `resolveDataRoot`, the same function the server and the e2e reset read
 * (D-196), so the three cannot disagree about which folder is meant — and a blank value means unset
 * here too, rather than resolving against the working directory.
 *
 * **This is not where the root is validated.** It reports what was asked for; `e2e/health.setup.ts`
 * asserts the answering server agrees *and* that the folder is under `data-e2e/`, computed from its own
 * location rather than from the environment. Trusting a variable because the variable said so is the
 * circularity §7's banner is about.
 */
export function currentRun(env: NodeJS.ProcessEnv = process.env): CurrentRun {
  const fallback = testShard(1, 1)

  return {
    api: Number(env.PORT ?? String(fallback.api)),
    web: Number(env.HAMRAH_WEB_PORT ?? String(fallback.web)),
    dataRoot: resolveDataRoot(env, fallback.dataRoot),
  }
}

/**
 * **The origin this process's specs talk to.**
 *
 * Seven files used to carry the literal `http://127.0.0.1:5173` — six of them as a `storageState`
 * origin, which must match `baseURL` exactly or the language preference is seeded for a site the
 * browser never visits and the spec silently reads the app in the wrong language. One home, so a
 * shard's port cannot disagree with its own storage.
 */
export const WEB_ORIGIN = `http://127.0.0.1:${String(currentRun().web)}`
