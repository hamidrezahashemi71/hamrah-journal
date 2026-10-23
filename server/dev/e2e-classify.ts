import { z } from 'zod'

/**
 * **Why a red e2e shard is red — and whether one automatic retry is allowed (VERIFY-RETRY, D-692).**
 *
 * On the owner's connection the e2e stage fails on network drops, and before this a drop meant the whole
 * `pnpm verify` from the start — GREEN-3 took three ~35-minute runs. But two of those three failures were
 * not network at all (a 30 s test timeout, an assertion 1 in 6), and a retry that swallowed those would
 * be the harness hiding a flaky test from the person who has to fix it.
 *
 * So the rule is narrow and leans one way: **a shard is NETWORK only when every failure in it says so,
 * its report is readable, and its server's own log shows no fault.** Everything ambiguous is FLAKY,
 * never retried, and named in the summary. Pure: the report's text and the shard's output in, a verdict out.
 */
export type FailureCause = 'NETWORK' | 'FLAKY'

export interface Failure {
  readonly spec: string
  readonly title: string
  readonly cause: FailureCause
  readonly reason: string
}

export interface ShardVerdict {
  readonly cause: FailureCause
  readonly failures: readonly Failure[]
  /** Why the shard as a whole is FLAKY when no single failure says so — the report, or the server's log. */
  readonly shardReason: string | null
}

// Only what is read here; anything else in Playwright's JSON is ignored, and a shape that does not
// parse is a FLAKY shard rather than a guess.
const ErrorShape = z.object({ message: z.string().optional(), stack: z.string().optional() })
const AttachmentShape = z.object({ name: z.string(), path: z.string().optional() })
const ResultShape = z.object({
  status: z.string().optional(),
  errors: z.array(ErrorShape).default([]),
  error: ErrorShape.optional(),
  attachments: z.array(AttachmentShape).default([]),
})

/**
 * A trace file's path in, the page-load network failure it records out (`trace-evidence.ts`), or null. Injected,
 * so this file stays pure; `verify` passes `traceEvidenceAt`, and with none given no trace is ever read.
 */
export type TraceReader = (file: string) => string | null
const NO_TRACES: TraceReader = () => null
const TestShape = z.object({ projectName: z.string().default(''), results: z.array(ResultShape) })
const SpecShape = z.object({ title: z.string(), file: z.string(), tests: z.array(TestShape) })
interface SuiteShape {
  readonly specs?: readonly z.infer<typeof SpecShape>[] | undefined
  readonly suites?: readonly SuiteShape[] | undefined
}
const Suite: z.ZodType<SuiteShape> = z.lazy(() =>
  z.object({ specs: z.array(SpecShape).optional(), suites: z.array(Suite).optional() }),
)
const ReportShape = z.object({ suites: z.array(Suite), errors: z.array(ErrorShape).default([]) })

// eslint-disable-next-line no-control-regex -- the ESC of a terminal colour code is exactly what is removed
const ANSI = /\u001b\[[0-9;]*m/g

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', '0.0.0.0'])

/** Chromium's own words for "the machine's network changed or went away" — never an app fault. */
const CHROMIUM_NETWORK = /net::ERR_(NETWORK_CHANGED|INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE)\b/
const SOCKET_DROP = /\bE(CONNRESET|CONNREFUSED)\b/
const NAVIGATION_TIMEOUT = /\b(page|frame)\.(goto|reload|goBack|goForward|waitForURL|waitForNavigation): Timeout \d+ms exceeded/
const PLAIN_TIMEOUT = /Test timeout of \d+ms exceeded/

/**
 * **Evidence that the shard's own server failed**, in its `[WebServer]` lines. Deliberately not "any line
 * with Error in it": the API reports the never-present connector on port 9 by design (D-241), so routine
 * refusals to `127.0.0.1:9` would make every shard look broken. These are the server going away.
 */
const SERVER_FAULT = /http proxy error|EADDRINUSE|uncaught|unhandled|Restarting '|SqliteError|exited with code [1-9]/i

/** Every host a message names, from its URLs and its `host:port` pairs. */
export function hostsIn(message: string): string[] {
  const hosts = new Set<string>()
  for (const match of message.matchAll(/\b[a-z][a-z0-9+.-]*:\/\/(\[[^\]]+\]|[^/:\s]+)/gi)) hosts.add(match[1] ?? '')
  for (const match of message.matchAll(/\b(\d{1,3}(?:\.\d{1,3}){3}|localhost|\[?::1\]?)(?=:\d+)/g)) hosts.add(match[1] ?? '')
  hosts.delete('')
  return [...hosts].map((host) => host.toLowerCase())
}

/**
 * A line of the source excerpt Playwright prints under an error (`  83 |   await expect(…)`, `> 84 | …`, `     |   ^`)
 * or of its stack (`at measure (…)`). The spec's own code, not what went wrong: on VERIFY-RETRY's first real run
 * a `waitForLoadState` timeout was called an assertion because the line above it, shown in the excerpt, held an
 * `expect(`.
 */
const NOT_THE_ERROR = /^\s*(>?\s*\d+\s*\||\|\s|at\s)/

export function errorTextOf(rawMessage: string): string {
  return rawMessage.replace(ANSI, '').split('\n').filter((line) => !NOT_THE_ERROR.test(line)).join('\n')
}

/** One failed result, read the way the brief orders it: assertion, then timeout, then network, else FLAKY. */
export function classifyFailure(status: string | undefined, rawMessage: string): { cause: FailureCause; reason: string } {
  const message = errorTextOf(rawMessage)
  if (/\bexpect\(/.test(message)) return { cause: 'FLAKY', reason: 'assertion failure' }
  if (status === 'timedOut' || PLAIN_TIMEOUT.test(message)) return { cause: 'FLAKY', reason: 'plain test timeout' }

  const chromium = CHROMIUM_NETWORK.exec(message)
  if (chromium !== null) return { cause: 'NETWORK', reason: chromium[0] }

  const drop = SOCKET_DROP.exec(message)
  if (drop !== null) {
    const hosts = hostsIn(message)
    if (hosts.length === 0) return { cause: 'FLAKY', reason: `${drop[0]} to no named host` }
    // A reset from our own API or Vite is our server dying, not his connection.
    if (hosts.some((host) => LOOPBACK.has(host))) return { cause: 'FLAKY', reason: `${drop[0]} from this shard's own server` }
    return { cause: 'NETWORK', reason: `${drop[0]} to ${hosts.join(', ')}` }
  }

  const navigation = NAVIGATION_TIMEOUT.exec(message)
  if (navigation !== null) return { cause: 'NETWORK', reason: 'navigation timeout' }

  return { cause: 'FLAKY', reason: 'unrecognised failure' }
}

function* specsOf(suites: readonly SuiteShape[]): Generator<z.infer<typeof SpecShape>> {
  for (const suite of suites) {
    yield* suite.specs ?? []
    yield* specsOf(suite.suites ?? [])
  }
}

const textOf = (error: z.infer<typeof ErrorShape>): string => [error.message, error.stack].filter(Boolean).join('\n')

/** The `[WebServer]` line that shows the shard's own server failing, if any. */
export function serverFaultIn(output: string): string | null {
  const line = output
    .replace(ANSI, '')
    .split('\n')
    .find((candidate) => candidate.includes('[WebServer]') && SERVER_FAULT.test(candidate))
  return line === undefined ? null : line.trim()
}

/**
 * **An assertion that failed on a page the network never let load** (owner's ruling 2026-10-23, D-694). Only an
 * assertion is reconsidered, and only by the failing result's own `trace` attachment: a plain timeout, an
 * unrecognised error, or an assertion with no trace or no page-load failure in it stays exactly as it was.
 */
function withTrace(
  verdict: { cause: FailureCause; reason: string },
  attachments: readonly z.infer<typeof AttachmentShape>[],
  traceOf: TraceReader,
): { cause: FailureCause; reason: string } {
  if (verdict.cause !== 'FLAKY' || verdict.reason !== 'assertion failure') return verdict
  const trace = attachments.find((attachment) => attachment.name === 'trace' && attachment.path !== undefined)
  const evidence = trace?.path === undefined ? null : traceOf(trace.path)
  return evidence === null ? verdict : { cause: 'NETWORK', reason: `assertion after ${evidence} (trace)` }
}

/**
 * A red shard's verdict. `reportText` is Playwright's JSON report (null when the file was never written —
 * a shard that died before reporting is FLAKY: nothing says it was the network). `output` is everything
 * the shard printed, `[WebServer]` lines included. `traceOf` reads a failed test's own trace (D-694).
 */
export function classifyShard(reportText: string | null, output: string, traceOf: TraceReader = NO_TRACES): ShardVerdict {
  const flaky = (shardReason: string, failures: readonly Failure[] = []): ShardVerdict => ({ cause: 'FLAKY', failures, shardReason })
  if (reportText === null) return flaky('no JSON report — the shard ended before Playwright reported')

  let parsed: z.infer<typeof ReportShape>
  try {
    parsed = ReportShape.parse(JSON.parse(reportText))
  } catch {
    return flaky('the JSON report could not be read')
  }

  const failures: Failure[] = []
  for (const spec of specsOf(parsed.suites)) {
    for (const test of spec.tests) {
      const last = test.results.at(-1)
      if (last === undefined || last.status === 'passed' || last.status === 'skipped') continue
      const message = [...last.errors, ...(last.error ? [last.error] : [])].map(textOf).join('\n')
      const title = test.projectName === '' ? spec.title : `[${test.projectName}] ${spec.title}`
      // The report names files relative to `testDir`; the summary names them from the repository root.
      const verdict = withTrace(classifyFailure(last.status, message), last.attachments, traceOf)
      failures.push({ spec: `e2e/${spec.file.replaceAll('\\', '/')}`, title, ...verdict })
    }
  }

  if (parsed.errors.length > 0) {
    const message = parsed.errors.map(textOf).join('\n').replace(ANSI, '').split('\n')[0] ?? ''
    return flaky(`an error outside any test: ${message}`, failures)
  }
  if (failures.length === 0) return flaky('the shard failed with no failed test in its report')
  if (failures.some((failure) => failure.cause === 'FLAKY')) return flaky('at least one failure is not network', failures)

  const fault = serverFaultIn(output)
  if (fault !== null) return flaky(`the shard's own server failed: ${fault}`, failures)

  return { cause: 'NETWORK', failures, shardReason: null }
}
