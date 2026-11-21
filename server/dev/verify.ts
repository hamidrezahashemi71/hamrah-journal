import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { classifyShard } from './e2e-classify.ts'
import { runShard, warmViteCache } from './e2e-shards.ts'
import { checkGate, OWNER_GO, ownerGoFrom } from './gate-checks.ts'
import { runPreflight } from './preflight.ts'
import { readSlowWaits, slowWaitLines } from './slow-waits.ts'
import { traceEvidenceAt } from './trace-evidence.ts'
import { DEFAULT_SHARDS, testShard } from './test-ports.ts'
import { workingTreeHash } from './tree-hash.ts'
import { fileHistory } from './verify-history.ts'
import { fileMarkers } from './verify-markers.ts'
import { measureIdleStart, START_SPAWNS, startTimeLine } from './start-time.ts'
import { runVerify, type ChainRun, type ShardAttempt } from './verify-run.ts'

/**
 * **`pnpm verify` — the commit gate (CLAUDE.md rule 13), resumable** (VERIFY-RETRY, D-691, D-692).
 *
 * The same stages as the `&&` chain it replaces — typecheck, lint, unit, integration, then every e2e shard —
 * in the same order, each stopping the run on red as `&&` did; since MOD-0 the import ratchet (`imports`, D-1054)
 * runs between lint and unit. Two things are new:
 *
 *   - every green stage writes a pass against the working copy's tree hash, and **`pnpm verify --resume`**
 *     runs only the stages with no pass for the tree as it is now. Change any file and nothing is trusted.
 *   - an e2e shard whose every failure is the network is run **once** more. Anything else is FLAKY: not
 *     retried, and named in the summary.
 *
 * `--resume` is still `pnpm verify`; `verify:fast` is still not a substitute for either.
 */
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const CACHE = path.join(REPO_ROOT, 'node_modules', '.cache', 'hamrah-verify')
const SCRIPTS = { typecheck: 'typecheck', lint: 'lint', imports: 'imports', unit: 'test:unit', integration: 'test:integration' } as const

/** `pnpm <script>`, as the chain ran it. A literal from `SCRIPTS`, so the shell sees nothing variable. */
function runChain(stage: keyof typeof SCRIPTS): Promise<ChainRun> {
  const started = Date.now()
  console.log(`\nverify — ${stage}`)
  return new Promise<ChainRun>((resolve) => {
    const child = spawn(`pnpm ${SCRIPTS[stage]}`, { cwd: REPO_ROOT, env: process.env, stdio: 'inherit', shell: true })
    child.on('exit', (code) => {
      resolve({ code: code ?? 1, seconds: Math.round((Date.now() - started) / 1000) })
    })
  })
}

async function runE2eShard(shard: number, attempt: 1 | 2): Promise<ShardAttempt> {
  const jsonReport = path.join(CACHE, `s${String(shard)}-attempt${String(attempt)}.json`)
  const slowWaitsFile = path.join(CACHE, `s${String(shard)}-attempt${String(attempt)}.slow.json`) // FLAKY-4 (D-1062)
  // Emptied, not deleted (one caller removes files, `permanent-delete.test.ts`): a shard that dies before
  // reporting must never be classified from the previous run's report.
  fs.mkdirSync(CACHE, { recursive: true })
  fs.writeFileSync(jsonReport, '')
  fs.writeFileSync(slowWaitsFile, '')
  const finished = await runShard(testShard(shard, DEFAULT_SHARDS), [], {
    jsonReport,
    slowWaitsFile,
    // The retry keeps its evidence apart: a fresh run would otherwise empty `test-results/` for every shard.
    ...(attempt === 2 ? { outputDir: path.join(REPO_ROOT, 'test-results', `retry-s${String(shard)}`) } : {}),
  })
  const slowWaits = slowWaitLines(readSlowWaits(slowWaitsFile))
  if (finished.code === 0) return { code: 0, seconds: finished.seconds, verdict: null, slowWaits }
  const written = fs.existsSync(jsonReport) ? fs.readFileSync(jsonReport, 'utf8') : ''
  const report = written === '' ? null : written
  return { code: finished.code, seconds: finished.seconds, verdict: classifyShard(report, finished.output, traceEvidenceAt), slowWaits }
}

export function resumeFrom(argv: readonly string[]): boolean {
  const unknown = argv.filter((argument) => argument !== '--resume' && argument !== OWNER_GO)
  if (unknown.length > 0) throw new Error(`pnpm verify takes only --resume and ${OWNER_GO}, not ${unknown.join(' ')}`)
  return argv.includes('--resume')
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const resume = resumeFrom(argv)
  const { ownerGo } = ownerGoFrom(argv)

  const report = await runPreflight({ shards: DEFAULT_SHARDS })
  console.log('preflight —')
  for (const line of report.lines) console.log(line)
  if (!report.ok) {
    console.error('\n  preflight refused this run. Nothing of his was touched.\n')
    process.exitCode = 1
    return
  }
  // His three (GATE-1, D-1011): on battery, a position or an order open, his trading hours — unless he said go.
  const gate = await checkGate(ownerGo)
  for (const line of gate.lines) console.log(line)
  if (gate.refused) {
    console.error(`\n  preflight refused this run — the reasons above. Nothing of his was touched. On his go: pnpm verify ${OWNER_GO}\n`)
    process.exitCode = 1
    return
  }

  const summary: string[] = []
  const outcome = await runVerify({
    resume,
    shards: DEFAULT_SHARDS,
    treeHash: () => workingTreeHash(REPO_ROOT, CACHE),
    markers: fileMarkers(path.join(CACHE, 'passes.json')),
    runChain,
    beforeE2e: async () => {
      console.log(`\n  warming Vite's dependency cache once, so ${String(DEFAULT_SHARDS)} dev servers do not race for it\n`)
      await warmViteCache()
    },
    runShard: runE2eShard,
    // The idle server-start time, before the parallel integration stage — a measurement, never a gate (D-957).
    measureStart: async () => {
      console.log(`\nverify — start time (${String(START_SPAWNS)} idle starts of server/main.ts; a measurement, never a gate)`)
      return startTimeLine(await measureIdleStart(REPO_ROOT))
    },
    // Each run's stage durations, kept beside the passes — the next change's "before" (D-959). Never a gate.
    history: fileHistory(path.join(CACHE, 'history.jsonl')),
    gate: { owner_go: gate.owner_go, unchecked: gate.unchecked },
    log: (line) => {
      console.log(line)
      summary.push(line)
    },
  })

  // Each stage line is printed as it happens and again together at the end, below every stage's own output.
  console.log(`\nverify — summary\n${summary.join('\n')}\n`)
  if (!outcome.ready) process.exitCode = 1
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
