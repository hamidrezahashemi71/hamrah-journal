import { RULE_NAMES, type RuleName } from './imports-rules.ts'

/**
 * **The import ratchet's verdict, as a pure function of the baseline and the cruise** (MOD-0, D-1054).
 *
 * A violation is one edge — `from → to` under one rule (a cycle is each of its edges). The baseline is the edges each rule
 * found on the day it was recorded. **A run fails only on an edge the baseline does not hold** (his brief: "a run fails only
 * on a NEW one"). An edge the baseline holds that the cruise no longer finds is reported and never fails: it is a debt
 * paid, and it is taken out of `imports.baseline.json` by hand — the file is only ever made shorter
 * (`imports-ratchet.test.ts` caps every rule at its MOD-0 count).
 */
export interface Violation {
  readonly rule: RuleName
  readonly from: string
  readonly to: string
}

export type Baseline = Readonly<Record<RuleName, readonly string[]>>

export interface Verdict {
  /** Edges no baseline holds — each one fails the run. */
  readonly added: readonly Violation[]
  /** Recorded edges the cruise no longer finds — said, never a failure. */
  readonly gone: readonly Violation[]
  readonly counts: Readonly<Record<RuleName, { readonly recorded: number; readonly now: number }>>
}

export const edgeOf = (violation: Pick<Violation, 'from' | 'to'>): string => `${violation.from} -> ${violation.to}`

const isRule = (name: string): name is RuleName => (RULE_NAMES as readonly string[]).includes(name)

/** The cruise's own violations, as edges of our rules — once each (a module in two cycles is one edge). */
export function violationsOf(found: readonly { readonly rule: { readonly name: string }; readonly from: string; readonly to: string }[]): Violation[] {
  const seen = new Set<string>()
  const out: Violation[] = []
  for (const { rule, from, to } of found) {
    if (!isRule(rule.name)) continue
    const key = `${rule.name}|${from}|${to}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ rule: rule.name, from, to })
  }
  return out
}

export function compare(baseline: Baseline, current: readonly Violation[]): Verdict {
  const added: Violation[] = []
  const gone: Violation[] = []
  const counts = {} as Record<RuleName, { recorded: number; now: number }>
  for (const rule of RULE_NAMES) {
    const recorded = new Set(baseline[rule])
    const now = current.filter((violation) => violation.rule === rule)
    const nowEdges = new Set(now.map(edgeOf))
    added.push(...now.filter((violation) => !recorded.has(edgeOf(violation))))
    for (const edge of recorded) {
      if (nowEdges.has(edge)) continue
      const [from = '', to = ''] = edge.split(' -> ')
      gone.push({ rule, from, to })
    }
    counts[rule] = { recorded: recorded.size, now: nowEdges.size }
  }
  return { added, gone, counts }
}

/** A baseline holding exactly these edges, each rule's sorted — how MOD-0 recorded the day's (never a CLI mode). */
export function baselineOf(current: readonly Violation[]): Baseline {
  const out = {} as Record<RuleName, string[]>
  for (const rule of RULE_NAMES) out[rule] = [...new Set(current.filter((violation) => violation.rule === rule).map(edgeOf))].sort()
  return out
}
