import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../../shared/source-files.ts'

/**
 * **The mechanical player places nothing real and tells nobody — held by the import graph** (SIM-4; the brief's "no
 * order placement, no real connector", D-388, C5). Its orders go to the replay's player book and nowhere else: nothing
 * it can reach, however indirectly, may write an executor request file (the path to his real account), send Telegram,
 * raise a toast or a push, write an alert row, or call Claude. And it lives in the simulator alone: nothing outside
 * `server/sim/` imports it, so his journal cannot reach it. Its plays are insert-only.
 */
const sourcesOf = (folder: string): string[] => sourceFilesUnder(folder).filter((path) => !path.includes('.test.'))
const ENTRIES = [...sourcesOf('server/sim/player'), ...sourcesOf('shared/sim/player')]

const FORBIDDEN: readonly RegExp[] = [
  /^server\/executor\//, /^server\/ai\//,
  /^server\/live\/telegram/, /^server\/live\/deliver\.ts$/, /^server\/live\/notify-files\.ts$/, /^server\/live\/toast\.ts$/,
  /^server\/repository\/alert-events\.ts$/, /^server\/repository\/alert-pushes\.ts$/, /^server\/repository\/telegram-sends\.ts$/,
]

/** A runtime import or re-export of a relative path, over several lines too; `import type` / `export type` are not. */
const IMPORT = /(?:^|\n)\s*(?:import|export)(?!\s+type\b)\s[^;'"]*?from\s+'(\.{1,2}\/[^']+)'/g

function reachable(entries: readonly string[]): Map<string, readonly string[]> {
  const seen = new Map<string, readonly string[]>()
  const visit = (path: string, chain: readonly string[]): void => {
    if (seen.has(path)) return
    seen.set(path, chain)
    for (const match of readFileSync(join(ROOT, path), 'utf8').matchAll(IMPORT)) {
      const target = relative(ROOT, join(ROOT, dirname(path), match[1] ?? '')).split(sep).join('/')
      if (existsSync(join(ROOT, target))) visit(target, [...chain, target])
    }
  }
  for (const entry of entries) visit(entry, [entry])
  return seen
}

describe('the mechanical player reaches no order, alert or AI path', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('follows every import from the player and its decisions, and finds none of them', () => {
    const graph = reachable(ENTRIES)
    expect(graph.size).toBeGreaterThan(ENTRIES.length)
    expect([...graph].filter(([path]) => FORBIDDEN.some((pattern) => pattern.test(path))).map(([, chain]) => chain.join(' → '))).toEqual([])
  }, 60_000)

  it('would see one: the guard tick reaches the delivery it must never reach', () => {
    expect([...reachable(['server/live/tick.ts']).keys()].some((path) => FORBIDDEN.some((pattern) => pattern.test(path)))).toBe(true)
  })
})

describe('the player lives in the simulator alone', () => {
  it('is imported by nothing outside server/sim/ — his journal cannot reach it', () => {
    const importers = [...sourceFilesUnder('server'), ...sourceFilesUnder('shared'), ...sourceFilesUnder('client')]
      .filter((path) => !path.startsWith('server/sim/'))
      .filter((path) => [...readFileSync(join(ROOT, path), 'utf8').matchAll(IMPORT)].some((match) => /^server\/sim\/player\//.test(relative(ROOT, join(ROOT, dirname(path), match[1] ?? '')).split(sep).join('/'))))
    expect(importers).toEqual([])
  }, 60_000)
})

describe('mechanical_plays is insert-only', () => {
  const REWRITES: readonly RegExp[] = [
    /\b(?:UPDATE\s+(?:OR\s+\w+\s+)?|DELETE\s+FROM\s+|INSERT\s+OR\s+REPLACE\s+INTO\s+|REPLACE\s+INTO\s+)mechanical_plays\b/i,
    /\bINTO\s+mechanical_plays\b[^;`]*?\bDO\s+UPDATE\b/i,
  ]

  it('is never updated, deleted or replaced by any file in server/', () => {
    const hits = sourceFilesUnder('server').filter((path) => !path.includes('.test.'))
      .filter((path) => REWRITES.some((pattern) => pattern.test(readFileSync(join(ROOT, path), 'utf8'))))
    expect(hits).toEqual([])
  }, 60_000)

  it('would see one', () => {
    expect(REWRITES.some((pattern) => pattern.test('db.prepare(`UPDATE mechanical_plays SET reason = ?`)'))).toBe(true)
    expect(REWRITES.some((pattern) => pattern.test('INSERT INTO mechanical_plays (id) VALUES (?) ON CONFLICT (id) DO UPDATE SET id = 1'))).toBe(true)
  })
})
