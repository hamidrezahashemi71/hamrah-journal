import type { Failure, ShardVerdict } from './e2e-classify.ts'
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

export async function runVerify(deps: VerifyDeps): Promise<VerifyOutcome> {
  const tree = deps.treeHash()
  const toRun = new Set(stagesToRun(allStages(deps.shards), deps.markers.passed(tree), deps.resume))

  deps.log(`verify — tree ${tree}${deps.resume ? '  (--resume: trusting the passes recorded for this tree)' : ''}`)

  let ok = true
  let moved = false
  const flaky: string[] = []
  const networkNotes: string[] = []
  /** A pass is written only if the tree is still the one it ran on. */
  const stillTree = (): boolean => {
    if (deps.treeHash() === tree) return true
    moved = true
    return false
  }

  for (const stage of CHAIN) {
    if (!toRun.has(stage)) { deps.log(line(stage, 'skipped', null, 'passed on this tree')); continue }
    if (!ok) { deps.log(line(stage, 'not run', null, 'an earlier stage failed')); continue }
    if (stage === 'integration' && deps.measureStart !== undefined) deps.log(await startLine(deps.measureStart))
    const run = await deps.runChain(stage)
    deps.log(line(stage, run.code === 0 ? 'ok' : `FAILED (exit ${String(run.code)})`, run.seconds))
    if (run.code !== 0) ok = false
    else if (stillTree()) deps.markers.record(tree, stage)
    else ok = false
  }

  const shards = Array.from({ length: deps.shards }, (_unused, offset) => offset + 1)
  const pending = shards.filter((shard) => toRun.has(e2eStage(shard)))
  for (const shard of shards) if (!pending.includes(shard)) deps.log(line(e2eStage(shard), 'skipped', null, 'passed on this tree'))

  if (pending.length > 0 && !ok) {
    for (const shard of pending) deps.log(line(e2eStage(shard), 'not run', null, 'an earlier stage failed'))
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

      if (last.code === 0) {
        deps.log(line(stage, 'ok', seconds, tries.length === 2 ? `after one network retry (${dropped})` : ''))
        if (unmoved) deps.markers.record(tree, stage)
        return
      }
      ok = false
      deps.log(line(stage, `FAILED (exit ${String(last.code)})`, seconds, tries.length === 2 ? 'red again after its one network retry' : ''))
      const verdict = last.verdict
      if (verdict?.cause === 'NETWORK') { flaky.push(`${stage}: the network again on the retry — ${verdict.failures.map(named).join('; ')}`); return }
      const notNetwork = verdict?.failures.filter((failure) => failure.cause === 'FLAKY').map(named) ?? []
      flaky.push(...notNetwork.map((entry) => `${stage}: ${entry}`))
      if (notNetwork.length === 0) flaky.push(`${stage}: ${verdict?.shardReason ?? 'failed with nothing classified'}`)
    })
    if (!unmoved) ok = false
  }

  const ready = ok && !moved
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
  return { ready, tree, flaky }
}
