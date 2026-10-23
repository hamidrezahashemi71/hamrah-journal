import { describe, expect, it } from 'vitest'

import { classifyFailure, classifyShard, hostsIn } from './e2e-classify.ts'

/**
 * **Only the network is retried, and only when nothing else could explain the red** (VERIFY-RETRY, D-692).
 * Fixtures are Playwright's JSON report shape as `--reporter=json` writes it (1.62), cut down to the fields read.
 */
interface FakeFailure {
  readonly file: string
  readonly title: string
  readonly status: 'failed' | 'timedOut'
  readonly message: string
}

function report(failures: readonly FakeFailure[], errors: readonly string[] = []): string {
  return JSON.stringify({
    config: {},
    stats: {},
    errors: errors.map((message) => ({ message })),
    suites: [
      { title: 'health.setup.ts', file: 'health.setup.ts', specs: [{ title: 'health', file: 'health.setup.ts', tests: [{ projectName: 'precondition', results: [{ status: 'passed', errors: [] }] }] }] },
      ...failures.map((failure) => ({
        title: failure.file,
        file: failure.file,
        specs: [],
        suites: [{
          title: 'a describe',
          file: failure.file,
          specs: [{
            title: failure.title,
            file: failure.file,
            tests: [{ projectName: 'e2e', results: [{ status: failure.status, errors: [{ message: failure.message }] }] }],
          }],
        }],
      })),
    ],
  })
}

const QUIET_LOG = '[WebServer] [api]   api  http://127.0.0.1:8799   (serves /api and /media)\n  1 failed'

const ECONNRESET_EXTERNAL = 'Error: apiRequestContext.get: read ECONNRESET\nCall log:\n  - → GET https://fonts.example.com/css2?family=Vazirmatn'
const ECONNRESET_OURS = 'Error: apiRequestContext.post: read ECONNRESET\nCall log:\n  - → POST http://127.0.0.1:8799/api/accounts'
// GREEN-3's two, as Playwright words them.
const DAY_HEADER_TIMEOUT = 'Test timeout of 30000ms exceeded.\n\nError: locator.click: Test timeout of 30000ms exceeded.'
const LANGUAGE_TOGGLE_ASSERTION = "Error: \u001b[2mexpect(\u001b[22mlocator\u001b[2m).\u001b[22mtoHaveText\u001b[2m(\u001b[22mexpected\u001b[2m)\u001b[22m failed"

describe('one failure', () => {
  it('a fake ECONNRESET to an external host is NETWORK', () => {
    expect(classifyFailure('failed', ECONNRESET_EXTERNAL)).toEqual({ cause: 'NETWORK', reason: 'ECONNRESET to fonts.example.com' })
  })

  it('an ECONNRESET from this shard’s own server is not the network — it is our API going away', () => {
    expect(classifyFailure('failed', ECONNRESET_OURS).cause).toBe('FLAKY')
  })

  it('an ECONNRESET naming no host at all is not assumed to be the network', () => {
    expect(classifyFailure('failed', 'Error: read ECONNRESET').cause).toBe('FLAKY')
  })

  it('a plain test timeout is FLAKY, not NETWORK — even when the step that ran out was a navigation', () => {
    expect(classifyFailure('timedOut', DAY_HEADER_TIMEOUT)).toEqual({ cause: 'FLAKY', reason: 'plain test timeout' })
    expect(classifyFailure('timedOut', 'Error: page.goto: Test timeout of 30000ms exceeded.\nnavigating to "http://example.com/"').cause).toBe('FLAKY')
  })

  it('reads the error, not the spec’s code printed under it — VERIFY-RETRY’s first real red, verbatim', () => {
    const real = [
      'Test timeout of 30000ms exceeded.',
      '',
      'Error: page.waitForLoadState: Test timeout of 30000ms exceeded.',
      '',
      "  82 |         }",
      "  83 |         if (day.state === 'known' && day.events.length > 0) await expect(header(page).locator('[data-news-plan-toggle]')).toHaveText('و 5 رویداد دیگر')",
      "> 84 |         await page.waitForLoadState('networkidle')",
      '     |                    ^',
      '    at measure (C:\\Forex Trading\\hamrah-journal\\e2e\\day-header-rows.spec.ts:84:20)',
    ].join('\n')
    expect(classifyFailure('timedOut', real)).toEqual({ cause: 'FLAKY', reason: 'plain test timeout' })
    // And a network failure stays NETWORK when the line above it happens to assert something.
    const network = "Error: page.goto: net::ERR_NETWORK_CHANGED at http://127.0.0.1:5173/\n\n  12 |   await expect(page).toHaveURL('/')\n> 13 |   await page.goto('/')"
    expect(classifyFailure('failed', network).cause).toBe('NETWORK')
  })

  it('an assertion failure is FLAKY, whatever else its message mentions', () => {
    expect(classifyFailure('failed', LANGUAGE_TOGGLE_ASSERTION)).toEqual({ cause: 'FLAKY', reason: 'assertion failure' })
    expect(classifyFailure('failed', `${LANGUAGE_TOGGLE_ASSERTION}\nnet::ERR_NETWORK_CHANGED`).cause).toBe('FLAKY')
  })

  it('Chromium saying the network changed, and a navigation that timed out on its own, are NETWORK', () => {
    expect(classifyFailure('failed', 'Error: page.goto: net::ERR_NETWORK_CHANGED at http://127.0.0.1:5173/').cause).toBe('NETWORK')
    expect(classifyFailure('failed', 'Error: page.reload: Timeout 15000ms exceeded.').cause).toBe('NETWORK')
  })

  it('anything unrecognised is FLAKY', () => {
    expect(classifyFailure('failed', 'TypeError: cannot read properties of undefined')).toEqual({ cause: 'FLAKY', reason: 'unrecognised failure' })
  })

  it('names every host in a message, loopback included', () => {
    expect(hostsIn('connect ECONNREFUSED 10.0.0.7:443 → GET http://localhost:5173/x')).toEqual(['localhost', '10.0.0.7'])
  })
})

describe('a red shard', () => {
  const external: FakeFailure = { file: 'sync.spec.ts', title: 'pulls the deals', status: 'failed', message: ECONNRESET_EXTERNAL }

  it('is NETWORK when every failure is the network and its server log is quiet', () => {
    const verdict = classifyShard(report([external]), QUIET_LOG)
    expect(verdict.cause).toBe('NETWORK')
    expect(verdict.failures).toEqual([{ spec: 'e2e/sync.spec.ts', title: '[e2e] pulls the deals', cause: 'NETWORK', reason: 'ECONNRESET to fonts.example.com' }])
  })

  it('is FLAKY when the same failure sits beside a server-side error in the shard’s own log', () => {
    const log = `${QUIET_LOG}\n[WebServer] [web] 10:41:02 [vite] http proxy error: /api/accounts`
    const verdict = classifyShard(report([external]), log)
    expect(verdict.cause).toBe('FLAKY')
    expect(verdict.shardReason).toMatch(/own server failed: .*http proxy error/)
  })

  it('is FLAKY when one network failure sits beside one that is not', () => {
    const timeout: FakeFailure = { file: 'day-header-rows.spec.ts', title: 'the rows', status: 'timedOut', message: DAY_HEADER_TIMEOUT }
    expect(classifyShard(report([external, timeout]), QUIET_LOG).cause).toBe('FLAKY')
  })

  it('GREEN-3’s two real failures both stay FLAKY, each named with its spec', () => {
    const verdict = classifyShard(report([
      { file: 'day-header-rows.spec.ts', title: 'the rows', status: 'timedOut', message: DAY_HEADER_TIMEOUT },
      { file: 'language-toggle.spec.ts', title: 'toggles', status: 'failed', message: LANGUAGE_TOGGLE_ASSERTION },
    ]), QUIET_LOG)
    expect(verdict.cause).toBe('FLAKY')
    expect(verdict.failures.map((failure) => `${failure.spec}: ${failure.reason}`)).toEqual([
      'e2e/day-header-rows.spec.ts: plain test timeout',
      'e2e/language-toggle.spec.ts: assertion failure',
    ])
  })

  it('is FLAKY, never NETWORK, when its report is missing or unreadable', () => {
    expect(classifyShard(null, QUIET_LOG).cause).toBe('FLAKY')
    expect(classifyShard('{"suites": [', QUIET_LOG).cause).toBe('FLAKY')
    expect(classifyShard('{"not": "a report"}', QUIET_LOG).cause).toBe('FLAKY')
  })

  it('is FLAKY when it failed with no failed test, or with an error outside any test', () => {
    expect(classifyShard(report([]), QUIET_LOG).cause).toBe('FLAKY')
    expect(classifyShard(report([external], ['Error: Timed out waiting 60000ms from config.webServer.']), QUIET_LOG).cause).toBe('FLAKY')
  })
})

describe('an assertion and its own trace (owner’s ruling 2026-10-23, D-694)', () => {
  const traces = { blank: 'C:/runs/test-results/a/trace.zip', served: 'C:/runs/test-results/b/trace.zip' }
  // The real fixtures' evidence, as `traceEvidenceAt` reads them (`trace-evidence.test.ts`).
  const traceOf = (file: string): string | null => (file === traces.blank ? 'net::ERR_INTERNET_DISCONNECTED loading the script' : null)

  function withTrace(file: string | null, status: 'failed' | 'timedOut' = 'failed', message = LANGUAGE_TOGGLE_ASSERTION): string {
    const parsed = JSON.parse(report([{ file: 'day-tally.spec.ts', title: 'opens the day', status, message }])) as {
      suites: { suites?: { specs: { tests: { results: { attachments?: unknown[] }[] }[] }[] }[] }[]
    }
    const result = parsed.suites[1]?.suites?.[0]?.specs[0]?.tests[0]?.results[0]
    if (result !== undefined && file !== null) result.attachments = [{ name: 'screenshot', path: 'C:/runs/x.png' }, { name: 'trace', path: file, contentType: 'application/zip' }]
    return JSON.stringify(parsed)
  }

  it('is NETWORK when the trace shows the page failing to load — the blank page, then the failed toBeVisible', () => {
    const verdict = classifyShard(withTrace(traces.blank), QUIET_LOG, traceOf)
    expect(verdict.cause).toBe('NETWORK')
    expect(verdict.failures[0]?.reason).toBe('assertion after net::ERR_INTERNET_DISCONNECTED loading the script (trace)')
  })

  it('stays FLAKY when its trace shows the page loaded, when it has no trace, or when no reader is given', () => {
    expect(classifyShard(withTrace(traces.served), QUIET_LOG, traceOf).cause).toBe('FLAKY')
    expect(classifyShard(withTrace(null), QUIET_LOG, traceOf).cause).toBe('FLAKY')
    expect(classifyShard(withTrace(traces.blank), QUIET_LOG).cause).toBe('FLAKY')
  })

  it('a plain timeout is never reconsidered by its trace', () => {
    expect(classifyShard(withTrace(traces.blank, 'timedOut', DAY_HEADER_TIMEOUT), QUIET_LOG, traceOf).cause).toBe('FLAKY')
  })

  it('and the shard’s own server failing still vetoes it', () => {
    const log = `${QUIET_LOG}\n[WebServer] [api] SqliteError: database is locked`
    expect(classifyShard(withTrace(traces.blank), log, traceOf).cause).toBe('FLAKY')
  })
})
