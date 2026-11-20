import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **The server has one timer, and this is where it lives** (5L-A, D-386).
 *
 * Until the live guard, nothing in the journal ran on its own: every read of MetaTrader followed a press, and the
 * daily backup followed a write (`PHASE2_MT5_FILL_SPEC.md` §10, D-212). The owner's ruling of 2026-10-08 reverses
 * that **for the live features only**. This guard is what keeps "only": a `setInterval` or a `setTimeout` anywhere in
 * `server/` or `shared/` outside `server/live/loop.ts` fails here, so a second background job cannot arrive unnoticed.
 *
 * Test files are exempt — a test may wait. `setImmediate` is not a timer in this sense: it defers within a request
 * and schedules nothing.
 */
const THE_LOOP = 'server/live/loop.ts'
/**
 * Command-line tools the owner runs by hand, never imported by the server process, that must wait between reads.
 * Each is named with its reason, so a new one is a decision rather than a slip (D-727).
 */
const HAND_RUN_TOOLS = new Set([
  'server/dev/sim-record-day.ts', // reads at the guard's 5 s cadence, never faster (HAMRAH_SIM_SPEC.md §7)
  'server/deploy/release.ts', // scripts\release.ps1: bounded waits for the stopped ports and the started health (D-971)
  'server/dev/gate-checks.ts', // pnpm verify's gate: a quote re-read 1.5 s later, for at most ~10 s, before any stage (D-1011)
])
/**
 * The simulator's supervisor (SIM-3, owner's ruling 2026-10-24): one deadline re-armed by the window's heartbeat, and the
 * grace before a launcher that did not stop is killed — both `unref`'d, neither a poll (D-751). Named for the same reason.
 */
const SIM_SUPERVISOR = new Set(['server/sim/supervisor/supervisor.ts'])
/**
 * A wait inside one request, bounded, that schedules nothing after it answers: his one press that changes a live order's
 * conditions (UX-11 item 11, his ruling of 2026-11-19 13:20) waits at most 30 s for the EA's answer to its cancel, read
 * from the ledger the loop's pass writes, before it sends the plan again (D-1036). Not a background job — named here so
 * a second one is a decision.
 */
const REQUEST_WAITS = new Set(['server/executor/replace.ts'])
const TIMERS = new Set(['setInterval', 'setTimeout'])

function timersIn(source: string): string[] {
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && TIMERS.has(node.text)) found.push(node.text)
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile('scanned.ts', source, ts.ScriptTarget.Latest, true))
  return found
}

const production = ['server', 'shared'].flatMap((directory) => sourceFilesUnder(directory)).filter((path) => !path.endsWith('.test.ts'))

describe('timers in the server', () => {
  it('finds a planted timer, however it is reached — and not one in a comment or a string', () => {
    expect(timersIn('setInterval(() => {}, 1000)')).toEqual(['setInterval'])
    expect(timersIn('const wait = globalThis.setTimeout; wait(run, 5)')).toEqual(['setTimeout'])
    expect(timersIn("// setInterval(poll, 1000)\nconst note = 'setTimeout'")).toEqual([])
  })

  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('scans the server and the shared code, the loop among them', () => {
    expect(production.length).toBeGreaterThan(150)
    expect(production).toContain(THE_LOOP)
    expect(timersIn(readFileSync(join(ROOT, THE_LOOP), 'utf8'))).toContain('setInterval')
  }, 60_000)

  it('names only hand-run tools that exist and do wait — a stale entry is not a standing exemption', () => {
    for (const tool of [...HAND_RUN_TOOLS, ...SIM_SUPERVISOR, ...REQUEST_WAITS]) expect(timersIn(readFileSync(join(ROOT, tool), 'utf8')), tool).not.toEqual([])
  })

  it('finds no timer outside the live guard’s loop', () => {
    const elsewhere = production
      .filter((path) => path !== THE_LOOP && !HAND_RUN_TOOLS.has(path) && !SIM_SUPERVISOR.has(path) && !REQUEST_WAITS.has(path))
      .flatMap((path) => timersIn(readFileSync(join(ROOT, path), 'utf8')).map((timer) => `${path}: ${timer}`))
    expect(elsewhere, 'a background job needs the owner’s ruling and a line in ARCHITECTURE.md §6 (D-386)').toEqual([])
  }, 60_000)
})
