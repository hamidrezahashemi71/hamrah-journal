import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { checkGate, OWNER_GO, ownerGoFrom } from './gate-checks.ts'
import { runPreflight } from './preflight.ts'
import { DEFAULT_SHARDS, shardEnv, testShards, type TestShard } from './test-ports.ts'

/**
 * **`pnpm test:e2e` — the whole suite as several independent Playwright runs at once.**
 *
 * On 2026-10-07 the e2e leg was **586 seconds of a 612-second `pnpm verify`** — 96% of it, with 349
 * tests at roughly a second and a half each, strictly in series behind `workers: 1`. Everything else in
 * the chain put together was 26 seconds. A session runs verify many times, so that one leg was setting
 * the pace of entire days.
 *
 * ## Why four processes rather than four workers
 *
 * `workers: 4` was the obvious move and was rejected. Every mechanism this suite uses to know what it
 * is talking to is built out of Playwright *projects*: `health.setup.ts` and `rtl.setup.ts` are setup
 * projects every spec declares a dependency on (D-076), and `PROJECT_SLOT` in the sync specs hands
 * out MT5 logins by project name because that column is globally unique. Giving each worker its own
 * server means giving each one its own project, which breaks `PROJECT_SLOT` outright and moves D-076's
 * assertion — the one thing that saved his journal on day 9 — out of the structure that made it work.
 *
 * A shard is a whole `playwright test --shard=i/N`: its own `webServer`, its own precondition
 * projects, its own serial ordering. Nothing inside it changed, so nothing inside it had to be
 * re-proved. The suite's own ordering guarantees survive untouched, four times over, and
 * `backup-picker.spec.ts` — which replaces the entire journal and says in writing that it relies on
 * `workers: 1` — is still correct, now with a journal nobody else can see.
 *
 * **A faster suite that re-opened D-070 would be a bad trade at any speed.**
 *
 * ## Vite's dependency cache is warmed once, on purpose
 *
 * Four Vite dev servers starting at the same instant all look at `node_modules/.vite`, find it cold,
 * and pre-bundle the same dependencies into the same place. Doing that once up front costs a few
 * seconds and removes a race that would otherwise be rare, confusing and blamed on the diff.
 */
const require_ = createRequire(import.meta.url)
const PLAYWRIGHT_CLI = require_.resolve('@playwright/test/cli')
const VITE_CLI = path.join(path.dirname(require_.resolve('vite/package.json')), 'bin', 'vite.js')
// `fileURLToPath`, not `url.pathname`: on Windows that yields `/C:/Forex%20Trading/...`, which is
// neither a path nor decoded — and this repository's own folder has a space in it.
const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url))

export interface Finished {
  readonly shard: TestShard
  readonly code: number
  readonly seconds: number
  /** Everything the shard printed, `[WebServer]` lines included — what `e2e-classify.ts` reads (D-692). */
  readonly output: string
}

/**
 * What `pnpm verify` adds to a shard (D-692): Playwright's JSON report beside the `list` one on screen, and on
 * a network retry an output folder of its own, so the retry cannot empty the other shards' failure evidence.
 * With the JSON report, the slow-wait reporter too (FLAKY-4, D-1062) — the command line's `--reporter` replaces the
 * config's list — writing its findings to `slowWaitsFile` for the summary.
 */
export interface ShardOptions {
  readonly jsonReport?: string
  readonly slowWaitsFile?: string
  readonly outputDir?: string
}

/** The config names it too; the gate's `--reporter` must name it by its path. */
export const SLOW_WAITS_REPORTER = path.join(REPO_ROOT, 'server', 'dev', 'slow-waits-reporter.ts')

/** Prefix every line so four interleaved runs stay readable; keep what was printed. */
function pipePrefixed(stream: NodeJS.ReadableStream | null, label: string, to: NodeJS.WriteStream, kept: string[] = []): void {
  let rest = ''
  stream?.on('data', (chunk: Buffer) => {
    const text = rest + chunk.toString()
    const lines = text.split('\n')
    rest = lines.pop() ?? ''
    for (const line of lines) {
      to.write(`${label} ${line}\n`)
      kept.push(line)
    }
  })
  stream?.on('end', () => {
    if (rest !== '') {
      to.write(`${label} ${rest}\n`)
      kept.push(rest)
    }
  })
}

export function runShard(shard: TestShard, extra: readonly string[], options: ShardOptions = {}): Promise<Finished> {
  const started = Date.now()
  const label = `[s${String(shard.index)}]`
  const reporting = options.jsonReport === undefined ? [] : [`--reporter=list,json,${SLOW_WAITS_REPORTER}`]
  const output = options.outputDir === undefined ? [] : [`--output=${options.outputDir}`]
  const jsonEnv = {
    ...(options.jsonReport === undefined ? {} : { PLAYWRIGHT_JSON_OUTPUT_NAME: options.jsonReport }),
    ...(options.slowWaitsFile === undefined ? {} : { HAMRAH_SLOW_WAITS_FILE: options.slowWaitsFile }),
  }

  const child = spawn(
    process.execPath,
    [PLAYWRIGHT_CLI, 'test', `--shard=${String(shard.index)}/${String(shard.total)}`, ...reporting, ...output, ...extra],
    { env: { ...process.env, ...shardEnv(shard), ...jsonEnv }, stdio: ['ignore', 'pipe', 'pipe'] },
  )

  const kept: string[] = []
  pipePrefixed(child.stdout, label, process.stdout, kept)
  pipePrefixed(child.stderr, label, process.stderr, kept)

  return new Promise<Finished>((resolve) => {
    // `close`, not `exit`: the pipes are drained by then, so `output` holds the shard's last lines. Nothing
    // else holds them open — Playwright gives its web server and browsers pipes of their own.
    child.on('close', (code) => {
      resolve({ shard, code: code ?? 1, seconds: Math.round((Date.now() - started) / 1000), output: kept.join('\n') })
    })
  })
}

export async function warmViteCache(): Promise<void> {
  const child = spawn(process.execPath, [VITE_CLI, 'optimize'], {
    cwd: REPO_ROOT,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  pipePrefixed(child.stdout, '[warm]', process.stdout)
  pipePrefixed(child.stderr, '[warm]', process.stderr)

  await new Promise<void>((resolve) => {
    // A failure here is not fatal: the shards would each warm their own cache, which is slower and
    // racier but still correct. Saying so beats refusing the run over a cache.
    child.on('exit', (code) => {
      if (code !== 0) console.warn(`  (vite optimize exited ${String(code)}; the shards will warm their own cache)`)
      resolve()
    })
  })
}

export function shardCountFrom(argv: readonly string[]): number {
  const requested = argv.find((argument) => argument.startsWith('--shards='))?.split('=')[1]
  return requested === undefined ? DEFAULT_SHARDS : Number(requested)
}

/** Everything that is not ours goes to Playwright — a spec path, `--grep`, `--headed`. `--owner-go` is ours (D-1011). */
export function playwrightArgsFrom(argv: readonly string[]): string[] {
  return ownerGoFrom(argv).rest.filter((argument) => !argument.startsWith('--shards='))
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2)
  const total = shardCountFrom(argv)
  const extra = playwrightArgsFrom(argv)

  const report = await runPreflight({ shards: total })
  console.log('preflight —')
  for (const line of report.lines) console.log(line)
  if (!report.ok) {
    console.error('\n  preflight refused this run. Nothing of his was touched.\n')
    process.exitCode = 1
    return
  }
  // The same three as `pnpm verify` (his Q2, D-1011): four shards beside his journal wait for his go as the gate does.
  const gate = await checkGate(ownerGoFrom(argv).ownerGo)
  for (const line of gate.lines) console.log(line)
  if (gate.refused) {
    console.error(`\n  preflight refused this run — the reasons above. Nothing of his was touched. On his go: pnpm test:e2e ${OWNER_GO}\n`)
    process.exitCode = 1
    return
  }

  console.log(`\n  warming Vite's dependency cache once, so ${String(total)} dev servers do not race for it\n`)
  await warmViteCache()

  const started = Date.now()
  const finished = await Promise.all(testShards(total).map((shard) => runShard(shard, extra)))
  const seconds = Math.round((Date.now() - started) / 1000)

  console.log('\ne2e shards —')
  for (const result of finished) {
    console.log(
      `  shard ${String(result.shard.index)}/${String(result.shard.total)}  ` +
        `${result.code === 0 ? 'passed' : `FAILED (exit ${String(result.code)})`}  ${String(result.seconds)}s`,
    )
  }
  console.log(`  total ${String(seconds)}s\n`)

  // The real exit code: the first shard that failed, so a red shard cannot be mistaken for a green run.
  const failed = finished.find((result) => result.code !== 0)
  if (failed !== undefined) process.exitCode = failed.code
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
