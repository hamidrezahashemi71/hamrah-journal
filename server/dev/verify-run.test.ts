import { describe, expect, it } from 'vitest'

import { nowIsoWithOffset } from '../../shared/time.ts'
import { classifyShard } from './e2e-classify.ts'
import type { MarkerStore, Stage } from './verify-markers.ts'
import { isComplete, type VerifyRecord } from './verify-history.ts'
import { runVerify, runWithNetworkRetry, type ShardAttempt, type VerifyDeps } from './verify-run.ts'

/**
 * **What `pnpm verify` runs, skips and retries — with no process started** (VERIFY-RETRY, D-691, D-692).
 */
const TREE_A = 'a'.repeat(40)
const TREE_B = 'b'.repeat(40)
const ALL: Stage[] = ['typecheck', 'lint', 'imports', 'unit', 'integration', 'e2e-s1', 'e2e-s2', 'e2e-s3', 'e2e-s4']

/** Keeps every tree's passes, unlike the file store, so only the hash can be what tells them apart. */
function memoryMarkers(initial: Record<string, readonly Stage[]> = {}): MarkerStore {
  const byTree = new Map(Object.entries(initial).map(([tree, stages]) => [tree, new Set<string>(stages)]))
  return {
    passed: (tree) => byTree.get(tree) ?? new Set(),
    record: (tree, stage) => { byTree.set(tree, (byTree.get(tree) ?? new Set()).add(stage)) },
  }
}

const green: ShardAttempt = { code: 0, seconds: 100, verdict: null }

function failing(message: string, status: 'failed' | 'timedOut' = 'failed'): ShardAttempt {
  const report = JSON.stringify({
    errors: [],
    suites: [{ file: 'x.spec.ts', specs: [{ title: 'does x', file: 'x.spec.ts', tests: [{ projectName: 'e2e', results: [{ status, errors: [{ message }] }] }] }] }],
  })
  return { code: 1, seconds: 100, verdict: classifyShard(report, '') }
}
const NETWORK = failing('Error: page.goto: net::ERR_NETWORK_CHANGED at http://127.0.0.1:5173/')
const ASSERTION = failing('Error: expect(locator).toBeVisible() failed')
const TIMEOUT = failing('Test timeout of 30000ms exceeded.', 'timedOut')

function harness(overrides: Partial<VerifyDeps> = {}) {
  const ran: string[] = []
  const lines: string[] = []
  const deps: VerifyDeps = {
    resume: false,
    shards: 4,
    treeHash: () => TREE_A,
    markers: memoryMarkers(),
    runChain: (stage) => { ran.push(stage); return Promise.resolve({ code: 0, seconds: 1 }) },
    beforeE2e: () => Promise.resolve(),
    runShard: (shard, attempt) => { ran.push(`e2e-s${String(shard)}#${String(attempt)}`); return Promise.resolve(green) },
    log: (line) => { lines.push(line) },
    ...overrides,
  }
  return { deps, ran, lines, text: () => lines.join('\n') }
}

describe('the one network retry', () => {
  it('an assertion failure is not retried: the shard runs once', async () => {
    const calls: number[] = []
    const tries = await runWithNetworkRetry(2, (_shard, attempt) => { calls.push(attempt); return Promise.resolve(ASSERTION) })
    expect(calls).toEqual([1])
    expect(tries.at(-1)?.code).toBe(1)
  })

  it('a plain timeout is not retried either', async () => {
    const calls: number[] = []
    await runWithNetworkRetry(2, (_shard, attempt) => { calls.push(attempt); return Promise.resolve(TIMEOUT) })
    expect(calls).toEqual([1])
  })

  it('a NETWORK shard is retried once — and only once, even if the retry is the network again', async () => {
    const calls: number[] = []
    const tries = await runWithNetworkRetry(2, (_shard, attempt) => { calls.push(attempt); return Promise.resolve(NETWORK) })
    expect(calls).toEqual([1, 2])
    expect(tries.at(-1)?.code).toBe(1)
  })
})

describe('pnpm verify', () => {
  it('runs every stage and records each pass against the tree', async () => {
    const run = harness()
    const outcome = await runVerify(run.deps)
    expect(run.ran).toEqual(['typecheck', 'lint', 'imports', 'unit', 'integration', 'e2e-s1#1', 'e2e-s2#1', 'e2e-s3#1', 'e2e-s4#1'])
    expect(outcome).toEqual({ ready: true, tree: TREE_A, flaky: [] })
    expect(run.deps.markers.passed(TREE_A)).toEqual(new Set(ALL))
  })

  it('--resume on an unchanged tree re-runs nothing and still reports the hash it trusts', async () => {
    const run = harness({ resume: true, markers: memoryMarkers({ [TREE_A]: ALL }) })
    const outcome = await runVerify(run.deps)
    expect(run.ran).toEqual([])
    expect(outcome.ready).toBe(true)
    expect(run.text()).toContain(`verify — tree ${TREE_A}  (--resume`)
    expect(run.text()).toContain(`ready to commit: yes\ntree: ${TREE_A}`)
  })

  it('--resume runs only what has no pass for this tree — here, the one red shard', async () => {
    const run = harness({ resume: true, markers: memoryMarkers({ [TREE_A]: ALL.filter((stage) => stage !== 'e2e-s3') }) })
    await runVerify(run.deps)
    expect(run.ran).toEqual(['e2e-s3#1'])
  })

  it('any change to the tree invalidates every pass: --resume on a new hash runs everything', async () => {
    const run = harness({ resume: true, treeHash: () => TREE_B, markers: memoryMarkers({ [TREE_A]: ALL }) })
    const outcome = await runVerify(run.deps)
    expect(run.ran).toHaveLength(9)
    expect(outcome.tree).toBe(TREE_B)
  })

  it('a red chain stage stops the run, as `&&` did', async () => {
    const run = harness({ runChain: (stage) => { run.ran.push(stage); return Promise.resolve({ code: stage === 'lint' ? 2 : 0, seconds: 1 }) } })
    const outcome = await runVerify(run.deps)
    expect(run.ran).toEqual(['typecheck', 'lint'])
    expect(outcome.ready).toBe(false)
    expect(run.text()).toContain('ready to commit: no')
  })

  it('a FLAKY shard is not retried, blocks the commit and is named in the summary', async () => {
    const run = harness({ runShard: (shard, attempt) => { run.ran.push(`e2e-s${String(shard)}#${String(attempt)}`); return Promise.resolve(shard === 2 ? TIMEOUT : green) } })
    const outcome = await runVerify(run.deps)
    expect(run.ran.filter((entry) => entry.startsWith('e2e-s2'))).toEqual(['e2e-s2#1'])
    expect(outcome.ready).toBe(false)
    expect(outcome.flaky).toEqual(['e2e-s2: e2e/x.spec.ts › [e2e] does x — plain test timeout'])
    expect(run.deps.markers.passed(TREE_A).has('e2e-s2')).toBe(false)
  })

  it('a shard that passes on its network retry is green, and the drop is still reported', async () => {
    const run = harness({ runShard: (shard, attempt) => Promise.resolve(shard === 1 && attempt === 1 ? NETWORK : green) })
    const outcome = await runVerify(run.deps)
    expect(outcome.ready).toBe(true)
    expect(run.text()).toMatch(/e2e-s1 .*ok.*after one network retry/)
    expect(run.text()).toContain('NETWORK (retried once):')
  })

  it('prints the idle start time once, just before the integration stage — never a gate (D-957)', async () => {
    const run = harness({ measureStart: () => { run.ran.push('start-time'); return Promise.resolve('  start time   1700 ms') } })
    const outcome = await runVerify(run.deps)
    expect(run.ran.slice(0, 6)).toEqual(['typecheck', 'lint', 'imports', 'unit', 'start-time', 'integration'])
    expect(run.text()).toContain('  start time   1700 ms')
    expect(outcome.ready).toBe(true)
  })

  it('a measurement that throws says "not measured" and leaves the verdict to the stages', async () => {
    const run = harness({ measureStart: () => Promise.reject(new Error('no banner')) })
    const outcome = await runVerify(run.deps)
    expect(outcome.ready).toBe(true)
    expect(run.text()).toMatch(/start time +not measured +— no banner \(a measurement, never a gate\)/)
  })

  it('is not measured when the integration stage does not run — passed on this tree, or an earlier stage red', async () => {
    const measured: string[] = []
    const measureStart = (): Promise<string> => { measured.push('start-time'); return Promise.resolve('x') }
    await runVerify(harness({ resume: true, markers: memoryMarkers({ [TREE_A]: ALL.filter((stage) => stage !== 'e2e-s1') }), measureStart }).deps)
    const red = harness({ measureStart, runChain: (stage) => Promise.resolve({ code: stage === 'unit' ? 1 : 0, seconds: 1 }) })
    await runVerify(red.deps)
    expect(measured).toEqual([])
  })

  it('records nothing, and is not ready, when the tree changed during the run', async () => {
    let calls = 0
    const run = harness({ treeHash: () => (calls++ === 0 ? TREE_A : TREE_B) })
    const outcome = await runVerify(run.deps)
    expect(outcome.ready).toBe(false)
    expect(run.deps.markers.passed(TREE_A)).toEqual(new Set())
    expect(run.text()).toContain('the tree changed during the run')
  })
})

/** An in-memory history — never his `history.jsonl`. Offers the last complete run, as the file store does. */
function memoryHistory(initial: readonly VerifyRecord[] = []) {
  const kept = [...initial]
  return { kept, lastComplete: () => [...kept].reverse().find(isComplete) ?? null, append: (record: VerifyRecord) => { kept.push(record) } }
}
/** A clock that moves 1530 s between the run's start and its end. */
function clock(): () => Date {
  const reads = [new Date('2026-11-11T17:30:00Z'), new Date('2026-11-11T17:55:30Z')]
  return () => reads.shift() ?? new Date('2026-11-11T17:55:30Z')
}

describe('each stage’s duration, kept for the next run’s "before" (D-959)', () => {
  it('records every stage’s seconds, the start line and the total — and says it above the verdict', async () => {
    const history = memoryHistory()
    const run = harness({ history, now: clock(), runChain: (stage) => Promise.resolve({ code: 0, seconds: stage.length }), measureStart: () => Promise.resolve('  start time   453 ms') })
    await runVerify(run.deps)
    expect(history.kept).toEqual([{
      at: nowIsoWithOffset(new Date('2026-11-11T17:30:00Z')), tree: TREE_A, resume: false, ready: true, total_s: 1530, start_time: '  start time   453 ms',
      stages: [
        { stage: 'typecheck', result: 'ok', s: 9 }, { stage: 'lint', result: 'ok', s: 4 }, { stage: 'imports', result: 'ok', s: 7 }, { stage: 'unit', result: 'ok', s: 4 },
        { stage: 'integration', result: 'ok', s: 11 },
        ...ALL.slice(5).map((stage) => ({ stage, result: 'ok', s: 100 })),
      ],
    }])
    expect(run.text()).toMatch(/ {2}total +1530s[^\n]*\n {2}before +none recorded[^\n]*\n\nready to commit: yes\ntree: /)
  })

  it('"before" is the last complete run — never a --resume one — and a resumed run is kept as resumed', async () => {
    const full = { at: '2026-11-10T20:00:00+03:30', tree: TREE_B, resume: false, ready: true, total_s: 1700, start_time: null, stages: ALL.map((stage) => ({ stage, result: 'ok' as const, s: 1 })) }
    const history = memoryHistory([full, { ...full, resume: true, total_s: 30 }])
    const run = harness({ history, now: clock(), resume: true, markers: memoryMarkers({ [TREE_A]: ALL.filter((stage) => stage !== 'e2e-s1') }) })
    await runVerify(run.deps)
    expect(run.text()).toMatch(/ {2}before +2026-11-10 20:00, tree bbbbbbbb: typecheck 1s · [^\n]* · total 1700s/)
    const resumed = history.kept.at(-1)
    expect(resumed?.resume).toBe(true)
    expect(resumed?.stages).toContainEqual({ stage: 'unit', result: 'skipped', s: null })
    expect(resumed?.stages).toContainEqual({ stage: 'e2e-s1', result: 'ok', s: 100 })
  })

  /**
   * GATE-1 (D-1011): a run he said go for is recorded as one, with what it overrode and what it could not check — and an
   * ordinary run's line is as before. Red-proof, against this file alone: `gateRecord` returning nothing — red.
   */
  it('records what --owner-go overrode and what the gate could not check, and says both in the summary', async () => {
    const history = memoryHistory()
    const gate = { owner_go: ["it is 10:12 on the broker's clock — inside his trading hours, 09:00–15:30"], unchecked: ['positions and orders: the connector does not answer, so nothing of his is being read'] }
    const run = harness({ history, now: clock(), gate })
    await runVerify(run.deps)
    expect(history.kept[0]).toMatchObject({ owner_go: gate.owner_go, unchecked: gate.unchecked })
    expect(run.text()).toContain("verify — OVERRIDDEN by --owner-go: it is 10:12 on the broker's clock — inside his trading hours, 09:00–15:30")
    expect(run.text()).toContain('verify — not checked: positions and orders: the connector does not answer')

    const plain = memoryHistory()
    await runVerify(harness({ history: plain, now: clock(), gate: { owner_go: [], unchecked: [] } }).deps)
    expect(plain.kept[0]).not.toHaveProperty('owner_go')
    expect(plain.kept[0]).not.toHaveProperty('unchecked')
  })

  it('a history that cannot be kept is one line, and the verdict is the stages’', async () => {
    const broken = { lastComplete: () => null, append: () => { throw new Error('disk full') } }
    const run = harness({ history: broken, now: clock() })
    const outcome = await runVerify(run.deps)
    expect(outcome.ready).toBe(true)
    expect(run.text()).toMatch(/ {2}history +not recorded +— disk full \(a record, never a gate\)\n\nready to commit: yes/)
  })
})

describe('every expect over 5 s, in the summary (FLAKY-4, D-1062)', () => {
  it('is named by shard, spec and line — for a green shard as for a red one — and decides nothing', async () => {
    const slow = (where: string): ShardAttempt => ({ ...green, slowWaits: [`${where}  6.1 s  [e2e] Expect "toBeVisible"`] })
    const run = harness({
      runShard: (shard) => Promise.resolve(shard === 2 ? { ...ASSERTION, slowWaits: ['e2e/b.spec.ts:9  9.8 s  [e2e] Expect "toHaveCount"'] } : shard === 3 ? slow('e2e/a.spec.ts:4') : green),
    })
    const outcome = await runVerify(run.deps)
    expect(outcome.ready).toBe(false)
    expect(run.text()).toContain([
      'SLOW WAITS (an expect over 5 s, the gate\'s former timeout — FLAKY-4; never a gate): 2',
      '  e2e-s2: e2e/b.spec.ts:9  9.8 s  [e2e] Expect "toHaveCount"',
      '  e2e-s3: e2e/a.spec.ts:4  6.1 s  [e2e] Expect "toBeVisible"',
    ].join('\n'))
  })

  it('says nothing when there was none', async () => {
    const run = harness()
    expect((await runVerify(run.deps)).ready).toBe(true)
    expect(run.text()).not.toContain('SLOW WAITS')
  })
})
