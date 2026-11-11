import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **Only his two routes can file a #live** (LIVE-1, owner's ruling of 2026-11-02 14:35: "ONLY his manual edits spawn
 * #live — system/guard updates (auto price, day sync) never do"). The rule's first half is the actor check in
 * `liveAnnotationOf`; this is the second: `fileLiveMoment` is called from his card patch and his image upload and from
 * nowhere else, so no sync, pass, guard, player or restore reaches it whatever actor it passes.
 *
 * The TypeScript AST, as `revision-writers.test.ts` reads it — a call, not a word in prose. Red-proof: a call added to
 * `applyDaySyncWrites` turns this red (and `live-moment.integration.test.ts`'s sync case with it).
 */
const CALLERS = ['server/http/card-image-routes.ts', 'server/http/card-write-routes.ts']

function callsIn(path: string): number {
  const source = ts.createSourceFile(path, readFileSync(join(ROOT, path), 'utf8'), ts.ScriptTarget.Latest, true)
  let found = 0
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'fileLiveMoment') found += 1
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

describe('who can file a #live', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('is his card patch and his image upload, each once, and nothing else in the server', () => {
    const calling = sourceFilesUnder('server')
      .filter((path) => !path.endsWith('.test.ts'))
      .flatMap((path) => { const count = callsIn(path); return count === 0 ? [] : [`${path}: ${String(count)}`] })
    expect(calling).toEqual(CALLERS.map((path) => `${path}: 1`))
  }, 60_000)
})
