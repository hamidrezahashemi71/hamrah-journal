import { describe, expect, it } from 'vitest'

import { readBaseline, report } from './imports.ts'
import { baselineOf, compare, violationsOf, type Baseline, type Violation } from './imports-ratchet.ts'
import { RULE_NAMES, type RuleName } from './imports-rules.ts'

/**
 * **The import ratchet** (MOD-0, D-1054): the compare that decides the gate stage, and the baseline file itself.
 *
 * **`RECORDED_ON_MOD0` is what each rule found on 2026-11-21** at `bed0a0fe`, and no rule's recorded edges may ever be
 * more — the one way to silence the stage is to add the new edge to `imports.baseline.json`, and this is what refuses it
 * (D-141's `RECORDED_ON_11E`, the same shape). It cannot see an edit to these numbers themselves.
 */
const RECORDED_ON_MOD0: Readonly<Record<RuleName, number>> = {
  'feature-past-index': 736,
  'server-imports-client': 3,
  'repository-imports-upward': 2,
  'no-circular': 45,
  'core-imports-module': 235,
}

const empty = (): Record<RuleName, string[]> =>
  Object.fromEntries(RULE_NAMES.map((rule) => [rule, [] as string[]])) as Record<RuleName, string[]>

const edge = (rule: RuleName, from: string, to: string): Violation => ({ rule, from, to })

describe('compare', () => {
  const baseline: Baseline = { ...empty(), 'server-imports-client': ['server/a.ts -> client/b.ts'], 'no-circular': ['x.ts -> y.ts', 'y.ts -> x.ts'] }

  it('passes a cruise that finds exactly the recorded edges', () => {
    const verdict = compare(baseline, [edge('server-imports-client', 'server/a.ts', 'client/b.ts'), edge('no-circular', 'x.ts', 'y.ts'), edge('no-circular', 'y.ts', 'x.ts')])
    expect(verdict.added).toEqual([])
    expect(verdict.gone).toEqual([])
    expect(verdict.counts['no-circular']).toEqual({ recorded: 2, now: 2 })
  })

  it('fails on an edge no rule recorded — the same path under another rule is still new', () => {
    const verdict = compare(baseline, [edge('server-imports-client', 'server/a.ts', 'client/b.ts'), edge('core-imports-module', 'server/a.ts', 'client/b.ts')])
    expect(verdict.added).toEqual([edge('core-imports-module', 'server/a.ts', 'client/b.ts')])
  })

  it('reports a recorded edge that is gone, and never fails for it', () => {
    const verdict = compare(baseline, [])
    expect(verdict.added).toEqual([])
    expect(verdict.gone).toEqual([edge('server-imports-client', 'server/a.ts', 'client/b.ts'), edge('no-circular', 'x.ts', 'y.ts'), edge('no-circular', 'y.ts', 'x.ts')])
    expect(report(verdict, 1).at(-1)).toBe('imports — green in 1 s')
  })

  it('says RED and names each new edge', () => {
    const lines = report(compare(baseline, [edge('feature-past-index', 'client/features/a/x.ts', 'client/features/b/y.ts')]), 2)
    expect(lines).toContain('  NEW   feature-past-index  client/features/a/x.ts -> client/features/b/y.ts')
    expect(lines.at(-1)).toBe('imports — RED in 2 s')
  })
})

describe('the cruise’s violations', () => {
  it('keeps only the five rules, once per edge', () => {
    const found = [
      { rule: { name: 'no-circular' }, from: 'x.ts', to: 'y.ts' },
      { rule: { name: 'no-circular' }, from: 'x.ts', to: 'y.ts' },
      { rule: { name: 'not-ours' }, from: 'x.ts', to: 'z.ts' },
    ]
    expect(violationsOf(found)).toEqual([edge('no-circular', 'x.ts', 'y.ts')])
  })

  it('records each rule’s edges sorted and once', () => {
    const recorded = baselineOf([edge('no-circular', 'y.ts', 'x.ts'), edge('no-circular', 'x.ts', 'y.ts'), edge('no-circular', 'x.ts', 'y.ts')])
    expect(recorded['no-circular']).toEqual(['x.ts -> y.ts', 'y.ts -> x.ts'])
    expect(recorded['feature-past-index']).toEqual([])
  })
})

describe('imports.baseline.json', () => {
  const recorded = readBaseline()

  it('holds every rule, each sorted and without a repeat', () => {
    for (const rule of RULE_NAMES) {
      const edges = recorded[rule]
      expect(edges, rule).toEqual([...new Set(edges)].sort())
      for (const line of edges) expect(line, rule).toMatch(/^\S+ -> \S+$/)
    }
  })

  it('never holds more edges for a rule than MOD-0 recorded — an edge is only ever taken out', () => {
    for (const rule of RULE_NAMES) expect(recorded[rule].length, rule).toBeLessThanOrEqual(RECORDED_ON_MOD0[rule])
  })
})
