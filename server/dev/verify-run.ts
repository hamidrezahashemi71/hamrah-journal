import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Failure, ShardVerdict } from './e2e-classify.ts'
import { beforeLine, totalLine, type HistoryStore, type StageRecord, type VerifyRecord } from './verify-history.ts'
import { allStages, CHAIN, e2eStage, stagesToRun, type MarkerStore, type Stage } from './verify-markers.ts'

/**
 * **`pnpm verify` as a sequence of stages, each with a pass written against the tree it ran on**
 * (VERIFY-RETRY, D-691, D-692). Everything that touches a process or a file is injected, so the rules —
 * what runs, what is skipped, what is retried, what "ready to commit" means — are tested with no process.
 *
 * The gate is unchanged: **every stage green for this exact tree.** `--resume` only stops a stage that
 * already passed on this tree from running a second time; it never turns a red stage green.
 */
export interface ChainRun {
  readonly code: number
  readonly seconds: number
}

/** One attempt at one e2e shard. `verdict` is null when it passed. */
export interface ShardAttempt {
  readonly code: number
  readonly seconds: number
  readonly verdict: ShardVerdict | null
  /** Every `expect` over 5 s, one line each (FLAKY-4, D-1062) — said in the summary, green or red, never a gate. */
  readonly slowWaits?: readonly string[]
}

export interface VerifyDeps {
  readonly resume: boolean
  readonly shards: number
  readonly treeHash: () => string
  readonly markers: MarkerStore
  readonly runChain: (stage: (typeof CHAIN)[number]) => Promise<ChainRun>
  /** Before the first shard starts (Vite's cache, D-293). */
  readonly beforeE2e: () => Promise<void>
  readonly runShard: (shard: number, attempt: 1 | 2) => Promise<ShardAttempt>
  readonly log: (line: string) => void
  /**
   * The idle server-start line (`start-time.ts`, the owner's ruling 2 of 2026-11-11, D-957): measured once, just before the
   * integration stage runs, and only then. **Never a gate** — whatever it does, or throws, the verdict is the stages'.
   */
  readonly measureStart?: () => Promise<string>
  /**
   * Where each run's stage durations are kept (`verify-history.ts`, D-959) — the summary's `total` and `before` lines come
   * with it. **Never a gate**: a store that throws is said in one line and the verdict is the stages'.
   */
  readonly history?: HistoryStore
  /** The run's clock, for `at` and the total. */
  readonly now?: () => Date
  /** What the gate overrode on his `--owner-go`, and what it could not check (`gate-checks.ts`, D-1011) — in the record. */
  readonly gate?: { readonly owner_go: readonly string[]; readonly unchecked: readonly string[] }
}

export interface VerifyOutcome {
  readonly ready: boolean
  readonly tree: string
  readonly flaky: readonly string[]
}

/**
 * **At most one retry, and only for a shard whose every failure is the network** (D-692). An assertion, a
 * plain timeout, a server fault or an unreadable report is never retried: it is FLAKY and goes to the summary.
 */
export async function runWithNetworkRetry(
  shard: number,
  run: (shard: number, attempt: 1 | 2) => Promise<ShardAttempt>,
): Promise<ShardAttempt[]> {
  const first = await run(shard, 1)
  if (first.code === 0 || first.verdict?.cause !== 'NETWORK') return [first]
  return [first, await run(shard, 2)]
}

const pad = (text: string, width: number): string => text.padEnd(width)
const line = (stage: Stage, result: string, seconds: number | null, note = ''): string =>
  `  ${pad(stage, 12)} ${pad(result, 18)} ${seconds === null ? '' : `${String(seconds)}s`}${note === '' ? '' : `  — ${note}`}`

const named = (failure: Failure): string => `${failure.spec} › ${failure.title} — ${failure.reason}`

/** The measurement's own line, or why there is none — never a throw out of the gate. */
async function startLine(measure: () => Promise<string>): Promise<string> {
  try {
    return await measure()
  } catch (cause: unknown) {
    return `  ${pad('start time', 12)} ${pad('not measured', 18)}   — ${cause instanceof Error ? cause.message : String(cause)} (a measurement, never a gate)`
  }
}

/**
 * The summary's `total` and `before` lines, then this run appended (D-959) — above the verdict, which stays the last lines.
 * `before` is read first, so it is never this run. A store that throws is one line, never a throw out of the gate.
 */
/** The gate's part of the record: present only when it has something to say, so an ordinary run's line is as before. */
function gateRecord(gate: VerifyDeps['gate']): Pick<VerifyRecord, 'owner_go' | 'unchecked'> {
  return {
    ...(gate === undefined || gate.owner_go.length === 0 ? {} : { owner_go: [...gate.owner_go] }),
    ...(gate === undefined || gate.unchecked.length === 0 ? {} : { unchecked: [...gate.unchecked] }),
  }
}

function keepHistory(history: HistoryStore, run: VerifyRecord, log: (line: string) => void): void {
  log(totalLine(run.total_s))
  try {
    log(beforeLine(history.lastComplete()))
    history.append(run)
  } catch (cause: unknown) {
    log(`  ${pad('history', 12)} ${pad('not recorded', 18)}   — ${cause instanceof Error ? cause.message : String(cause)} (a record, never a gate)`)
  }
}

export async function runVerify(deps: VerifyDeps): Promise<VerifyOutcome> {
  const tree = deps.treeHash()
  const toRun = new Set(stagesToRun(allStages(deps.shards), deps.markers.passed(tree), deps.resume))

  deps.log(`verify — tree ${tree}${deps.resume ? '  (--resume: trusting the passes recorded for this tree)' : ''}`)
  // In the summary, beside the verdict: a run he had to say go for says so, and what it could not check (D-1011).
  for (const refusal of deps.gate?.owner_go ?? []) deps.log(`verify — OVERRIDDEN by --owner-go: ${refusal}`)
  for (const line of deps.gate?.unchecked ?? []) deps.log(`verify — not checked: ${line}`)

  let ok = true
  let moved = false
  const flaky: string[] = []
  const networkNotes: string[] = []
  const slowWaits: string[] = [] // FLAKY-4 (D-1062): every expect over 5 s, every shard that ran, green or red
  const now = deps.now ?? (() => new Date())
  const startedAt = now()
  /** Every stage line is also a record of its duration (D-959). */
  const stages: StageRecord[] = []
  let startTime: string | null = null
  const record = (stage: Stage, result: StageRecord['result'], seconds: number | null, note = '', shown: string = result): void => {
    stages.push({ stage, result, s: seconds })
    deps.log(line(stage, shown, seconds, note))
  }
  /** A pass is written only if the tree is still the one it ran on. */
  const stillTree = (): boolean => {
    if (deps.treeHash() === tree) return true
    moved = true
    return false
  }

  for (const stage of CHAIN) {
    if (!toRun.has(stage)) { record(stage, 'skipped', null, 'passed on this tree'); continue }
    if (!ok) { record(stage, 'not run', null, 'an earlier stage failed'); continue }
    if (stage === 'integration' && deps.measureStart !== undefined) {
      startTime = await startLine(deps.measureStart)
      deps.log(startTime)
    }
    const run = await deps.runChain(stage)
    record(stage, run.code === 0 ? 'ok' : 'failed', run.seconds, '', run.code === 0 ? 'ok' : `FAILED (exit ${String(run.code)})`)
    if (run.code !== 0) ok = false
    else if (stillTree()) deps.markers.record(tree, stage)
    else ok = false
  }

  const shards = Array.from({ length: deps.shards }, (_unused, offset) => offset + 1)
  const pending = shards.filter((shard) => toRun.has(e2eStage(shard)))
  for (const shard of shards) if (!pending.includes(shard)) record(e2eStage(shard), 'skipped', null, 'passed on this tree')

  if (pending.length > 0 && !ok) {
    for (const shard of pending) record(e2eStage(shard), 'not run', null, 'an earlier stage failed')
  } else if (pending.length > 0) {
    await deps.beforeE2e()
    const attempts = await Promise.all(pending.map((shard) => runWithNetworkRetry(shard, deps.runShard)))
    const unmoved = stillTree()

    pending.forEach((shard, at) => {
      const tries = attempts[at] ?? []
      const last = tries.at(-1)
      const stage = e2eStage(shard)
      if (last === undefined) return
      const seconds = tries.reduce((sum, attempt) => sum + attempt.seconds, 0)
      const dropped = tries.length === 2 ? tries[0]?.verdict?.failures.map(named).join('; ') ?? '' : ''
      if (dropped !== '') networkNotes.push(`${stage}: ${dropped}`)
      for (const attempt of tries) slowWaits.push(...(attempt.slowWaits ?? []).map((wait) => `${stage}: ${wait}`))

      if (last.code === 0) {
        record(stage, 'ok', seconds, tries.length === 2 ? `after one network retry (${dropped})` : '')
        if (unmoved) deps.markers.record(tree, stage)
        return
      }
      ok = false
      record(stage, 'failed', seconds, tries.length === 2 ? 'red again after its one network retry' : '', `FAILED (exit ${String(last.code)})`)
      const verdict = last.verdict
      if (verdict?.cause === 'NETWORK') { flaky.push(`${stage}: the network again on the retry — ${verdict.failures.map(named).join('; ')}`); return }
      const notNetwork = verdict?.failures.filter((failure) => failure.cause === 'FLAKY').map(named) ?? []
      flaky.push(...notNetwork.map((entry) => `${stage}: ${entry}`))
      if (notNetwork.length === 0) flaky.push(`${stage}: ${verdict?.shardReason ?? 'failed with nothing classified'}`)
    })
    if (!unmoved) ok = false
  }

  const ready = ok && !moved
  if (deps.history !== undefined) {
    const totalS = Math.round((now().getTime() - startedAt.getTime()) / 1000)
    keepHistory(deps.history, { at: nowIsoWithOffset(startedAt), tree, resume: deps.resume, ready, total_s: totalS, start_time: startTime, stages, ...gateRecord(deps.gate) }, deps.log)
  }
  deps.log('')
  deps.log(`ready to commit: ${ready ? 'yes' : 'no'}${moved ? ' — the tree changed during the run, so nothing it proved is recorded' : ''}`)
  deps.log(`tree: ${tree}`)
  if (flaky.length > 0) {
    deps.log('FLAKY (not retried — queue for FLAKY-1):')
    for (const entry of flaky) deps.log(`  ${entry}`)
  }
  if (networkNotes.length > 0) {
    deps.log('NETWORK (retried once):')
    for (const entry of networkNotes) deps.log(`  ${entry}`)
  }
  if (slowWaits.length > 0) {
    deps.log(`SLOW WAITS (an expect over 5 s, the gate's former timeout — FLAKY-4; never a gate): ${String(slowWaits.length)}`)
    for (const entry of slowWaits) deps.log(`  ${entry}`)
  }
  return { ready, tree, flaky }
}
