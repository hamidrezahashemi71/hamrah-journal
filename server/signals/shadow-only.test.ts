import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **SHADOW means write only — held by the import graph** (SIG-A, owner's inputs 2026-10-31; D-388, D-696).
 *
 * Nothing the shadow pass or the detector can reach, however indirectly, may be a way to alert him or to touch an order:
 * the plan executor's server side (it writes MetaTrader's request files), the Telegram send, the delivery of alerts (the
 * recorder's push queue, the Windows toast), or the `alert_events` / `alert_pushes` rows that delivery reads — a level-2
 * or 3 row there would reach his phone by itself. Every relative import is followed from the entry files, transitively;
 * a path from them to any of these is red. A type-only import is erased before the code runs and is not followed;
 * `shared/executor/` is pure — no file, no request, no timer — so a schema reached through it acts on nothing.
 *
 * SIG-A's condition engine is held the same way (D-860, the owner's "NEVER an order, a stop move, a Telegram or a
 * toast"): a rule that fired is a line to read, and nothing it can reach acts.
 *
 * **One exception, his (DESK-NOTIFY-1 part A, D-1136, narrowing D-856 for the window only):** a new signal may raise the journal's
 * own desktop window, by his switch (`server/signals/notice.ts`). The door is HANDED IN by the composition root — never imported:
 * `server/tips/` (the door's own code, its window and its sound) is forbidden here with the rest, so the window stays the only
 * way out, and nothing here reaches an alert row, a Telegram send, a phone push, a Windows toast or an order.
 *
 * And the four tables are append-only (`server/repository/signals.ts`, `plan-condition-events.ts`, the quality labels):
 * no file in `server/` updates or deletes one of their rows — the account's delete takes them by cascade.
 */
const sourcesOf = (folder: string): string[] => sourceFilesUnder(folder).filter((path) => !path.includes('.test.') && !path.includes('/fixtures/'))
const ENTRIES = [
  ...sourcesOf('server/signals'), ...sourcesOf('shared/sp2l'),
  ...sourcesOf('server/plan-conditions'), 'server/live/last-positions.ts', ...sourcesOf('shared/plan-conditions'),
  // The blind quality call's own code (D-860): a label is stored, never alerted. `server/ai/quality.ts` itself is not
  // walked: its gate is every call's (`judge`), which READS the latest fired alert for the ALERT window — that it writes
  // no alert, push or Telegram row is `quality.integration.test.ts`'s.
  'server/ai/quality-input.ts', 'server/domain/ai/quality-pack.ts', 'server/domain/ai/quality-judge.ts',
  // BRK-1's pass and its definitions (D-872): a breakout snapshot is a record, never an alert, a weight or an order.
  ...sourcesOf('server/breakouts'), ...sourcesOf('shared/breakout'),
  // SIG-C's weekly pass, its route and the walk (D-888): a run and a reconciliation are records — silent, never an alert.
  ...sourcesOf('server/edge-health'), 'server/http/edge-health-routes.ts', ...sourcesOf('shared/edge-health'),
]

const FORBIDDEN: readonly RegExp[] = [
  /^server\/executor\//, /^server\/tips\//,
  /^server\/live\/telegram/, /^server\/live\/deliver\.ts$/, /^server\/live\/notify-files\.ts$/, /^server\/live\/toast\.ts$/,
  /^server\/repository\/alert-events\.ts$/, /^server\/repository\/alert-pushes\.ts$/, /^server\/repository\/telegram-sends\.ts$/,
]

/** A runtime import or re-export of a relative path, over several lines too; `import type` / `export type` are not. */
const IMPORT = /(?:^|\n)\s*(?:import|export)(?!\s+type\b)\s[^;'"]*?from\s+'(\.{1,2}\/[^']+)'/g

/** Every file reachable from `entries` by relative imports, each with the chain that reached it. */
function reachable(entries: readonly string[]): Map<string, readonly string[]> {
  const seen = new Map<string, readonly string[]>()
  const visit = (path: string, chain: readonly string[]): void => {
    if (seen.has(path)) return
    seen.set(path, chain)
    const source = readFileSync(join(ROOT, path), 'utf8')
    for (const match of source.matchAll(IMPORT)) {
      const target = relative(ROOT, join(ROOT, dirname(path), match[1] ?? '')).split(sep).join('/')
      if (existsSync(join(ROOT, target))) visit(target, [...chain, target])
    }
  }
  for (const entry of entries) visit(entry, [entry])
  return seen
}

describe('the shadow pass and the condition engine reach no alert and no order path', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('follows every import from the passes, the routes, the detector and the engine, and finds none of them', () => {
    const graph = reachable(ENTRIES)
    expect(graph.size).toBeGreaterThan(ENTRIES.length) // a walk that followed nothing would pass everything
    const hits = [...graph].filter(([path]) => FORBIDDEN.some((pattern) => pattern.test(path))).map(([, chain]) => chain.join(' → '))
    expect(hits).toEqual([])
  }, 60_000)

  it('would see one: the guard tick reaches the delivery it must never reach', () => {
    const graph = reachable(['server/live/tick.ts'])
    expect([...graph.keys()].some((path) => FORBIDDEN.some((pattern) => pattern.test(path)))).toBe(true)
  })
})

describe('signals, context_proposals, plan_condition_events, ai_quality_labels, edge_health, signal_reconciliations, signal_shadow_outcomes and signal_plans are append-only', () => {
  /** Every way SQLite rewrites a row: UPDATE, DELETE, INSERT OR REPLACE, REPLACE INTO, and an upsert's DO UPDATE. */
  const REWRITES: readonly RegExp[] = [
    /\b(?:UPDATE\s+(?:OR\s+\w+\s+)?|DELETE\s+FROM\s+|INSERT\s+OR\s+REPLACE\s+INTO\s+|REPLACE\s+INTO\s+)(?:signals|context_proposals|plan_condition_events|ai_quality_labels|edge_health|signal_reconciliations|signal_shadow_outcomes|signal_plans)\b/i,
    /\bINTO\s+(?:signals|context_proposals|plan_condition_events|ai_quality_labels|edge_health|signal_reconciliations|signal_shadow_outcomes|signal_plans)\b[^;`]*?\bDO\s+UPDATE\b/i,
  ]
  const rewrites = (source: string): boolean => REWRITES.some((pattern) => pattern.test(source))

  it('has no UPDATE, DELETE, REPLACE or upsert of any of them anywhere in server/', () => {
    const offenders = sourceFilesUnder('server').filter((path) => !path.includes('.test.') && rewrites(readFileSync(join(ROOT, path), 'utf8')))
    expect(offenders).toEqual([])
  }, 60_000)

  it.each([
    ['UPDATE signals SET status = ?'], ['DELETE FROM context_proposals WHERE id = ?'], ['INSERT OR REPLACE INTO signals (id) VALUES (?)'],
    ['REPLACE INTO context_proposals (id) VALUES (?)'], ['INSERT INTO signals (id) VALUES (@id) ON CONFLICT (account_id, symbol, signal_time) DO UPDATE SET e1_scaled = 1'],
    ['DELETE FROM plan_condition_events WHERE card_id = ?'], ['UPDATE ai_quality_labels SET label = ?'],
    ['INSERT INTO plan_condition_events (id) VALUES (@id) ON CONFLICT (card_id, condition) DO UPDATE SET fired_time = 1'],
    ['UPDATE edge_health SET sum_r_hundredths = ?'], ['DELETE FROM signal_reconciliations WHERE signal_id = ?'],
    ['INSERT INTO edge_health (id) VALUES (@id) ON CONFLICT (account_id, symbol, period_to) DO UPDATE SET trades = 1'],
    ['UPDATE signal_shadow_outcomes SET bt_outcome = ?'], ['DELETE FROM signal_shadow_outcomes WHERE signal_id = ?'],
    ['UPDATE signal_plans SET card_id = ?'], ['DELETE FROM signal_plans WHERE signal_id = ?'],
  ])('would see %s', (statement) => {
    expect(rewrites(`db.prepare(\`${statement}\`)`)).toBe(true)
  })

  it('does not take the repositories\' inserts for one', () => {
    expect(rewrites(readFileSync(join(ROOT, 'server/repository/signals.ts'), 'utf8'))).toBe(false)
    expect(rewrites(readFileSync(join(ROOT, 'server/repository/plan-condition-events.ts'), 'utf8'))).toBe(false)
    expect(rewrites(readFileSync(join(ROOT, 'server/repository/ai-quality-labels.ts'), 'utf8'))).toBe(false)
    expect(rewrites(readFileSync(join(ROOT, 'server/repository/edge-health.ts'), 'utf8'))).toBe(false)
    expect(rewrites(readFileSync(join(ROOT, 'server/repository/signal-reconciliations.ts'), 'utf8'))).toBe(false)
    expect(rewrites(readFileSync(join(ROOT, 'server/repository/signal-shadow-outcomes.ts'), 'utf8'))).toBe(false)
    expect(rewrites(readFileSync(join(ROOT, 'server/repository/signal-plans.ts'), 'utf8'))).toBe(false)
  })
})
