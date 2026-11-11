import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

import { connectorViolations, MT5_ALLOWED, type GuardRule } from '../../shared/connector-guard.ts'
import { ROOT } from '../../shared/source-files.ts'

/**
 * **The replay can place no order either** (SIM-1, D-728): the connector's own token rules, run over `sim/`.
 *
 * Kept: R1 (the order surface), R2/R3 (MetaTrader5 is never imported here — the simulated terminal stands in for
 * it), R4 (no name resolved at runtime), R5 (no string an order function's name could be built from). Not kept, by
 * what the replay is: R6 — its clock is driven by POST, on a path the journal never reads — and R8 — the fake
 * recorder writes files, by definition, and only under the SIM folder (`guard.py`). One exemption, by place: the
 * line in `main.py` that installs the simulated terminal as `sys.modules["MetaTrader5"]`.
 */

const SIM = 'sim'
const KEPT: ReadonlySet<GuardRule> = new Set(['R1', 'R2', 'R3', 'R4', 'R5'])
const INSTALLER = 'sim/replay/hamrah_sim_replay/main.py'
const TERMINAL = 'sim/replay/hamrah_sim_replay/terminal.py'
const SKIPPED = new Set(['__pycache__', '.pytest_cache'])

function filesUnder(directory: string): string[] {
  const found: string[] = []
  const walk = (absolute: string): void => {
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      if (entry.isDirectory()) { if (!SKIPPED.has(entry.name)) walk(join(absolute, entry.name)); continue }
      found.push(relative(ROOT, join(absolute, entry.name)).split(sep).join('/'))
    }
  }
  walk(join(ROOT, directory))
  return found
}

const files = filesUnder(SIM)
const python = files.filter((path) => path.endsWith('.py'))
const source = (path: string): string => readFileSync(join(ROOT, path), 'utf8')

describe('the replay connector is read-only too', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('has the replay to scan', () => {
    expect(python).toContain(INSTALLER)
    expect(python).toContain(TERMINAL)
    expect(python.length).toBeGreaterThanOrEqual(10)
  }, 60_000)

  it('holds only Python, Markdown and its .gitignore — nothing the scan cannot read', () => {
    expect(files.filter((path) => !/\.(py|md)$|\/\.gitignore$/.test(path))).toEqual([])
  }, 60_000)

  it('breaks none of the connector’s kept rules, but for the one line that installs the simulated terminal', () => {
    const found = python.flatMap((path) => connectorViolations(path, source(path)).filter((violation) => KEPT.has(violation.rule)))
    const lineOf = (text: string): number => source(INSTALLER).split('\n').findIndex((line) => line.includes(text)) + 1
    // The install, and the check that the connector bound what was installed — read off its own `mt5`, the one
    // name that says which module its calls reach. Each by its line, each for the rules it must break.
    const allowed = [
      { line: lineOf('sys.modules["MetaTrader5"] = terminal'), rules: ['R4', 'R5'] },
      { line: lineOf('assert_simulated(mt5_client.mt5, terminal)'), rules: ['R3'] },
    ]
    expect(allowed.every((entry) => entry.line > 0)).toBe(true)
    const exempt = found.filter((violation) => violation.path === INSTALLER
      && allowed.some((entry) => entry.line === violation.line && entry.rules.includes(violation.rule)))
    expect(exempt.map((violation) => violation.rule).sort()).toEqual(['R3', 'R4', 'R5'])
    expect(found.filter((violation) => !exempt.includes(violation))).toEqual([])
  }, 60_000)

  it('the simulated terminal has exactly the connector’s allow-list, and no other function', () => {
    const declared = /FUNCTIONS = \(([^)]*)\)/.exec(source(TERMINAL))?.[1]?.match(/"([a-z_]+)"/g)?.map((name) => name.slice(1, -1)) ?? []
    const assigned = [...source(TERMINAL).matchAll(/^ {4}terminal\.([a-z_]+) = /gm)].map((match) => match[1])
    expect(new Set(declared)).toEqual(MT5_ALLOWED)
    expect(new Set(assigned)).toEqual(new Set([...MT5_ALLOWED, 'pin']))
  })
})
