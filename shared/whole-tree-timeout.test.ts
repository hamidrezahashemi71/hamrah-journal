import { readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES } from './source-files.ts'

/**
 * **A test that walks the source tree says how long it may take** (the owner's ruling A of 2026-11-11, D-957) — so the
 * tree's growth can never again turn a guard red with no finding in it. PLAN-1 (2026-10-13) gave `no-absence-as-zero`
 * a whole-tree 60 s when forty new files took it past vitest's 5 s; MENTOR-1B's `no-reason-switch` was then written on the
 * default and WATCH-1's files took it past 5 s twice in one afternoon — a red gate each time, its list unchanged.
 *
 * **What counts as walking the tree** — said once, here: iterating `SCANNED_DIRECTORIES`, or calling a function named
 * `sourceFilesUnder` or `filesUnder` on a whole top-level directory (`'client'`, `'server'`, `'shared'`) or on any
 * non-literal path (a loop's folder, `path.join(ROOT, 'client')`). A literal sub-folder (`'server/domain/stats'`) is not
 * the tree. A non-literal path is counted even when it holds a sub-folder or a temp folder — the guard cannot tell them
 * apart, and a timeout on a test that did not need one costs nothing. **A scan test** is an `it`/`test` whose body reaches such a walk — directly, or through the file's own
 * top-level functions and constants. Each must carry an explicit timeout: its own (a number, or `{ timeout }`), or its
 * `describe`'s `{ timeout }`. A test beside it that checks the guard on a fixture string needs none.
 *
 * Red-proofs, each against this file alone, each red: `no-reason-switch`'s timeout removed — the guard names it; a walk
 * through a helper constant not followed; a describe's `{ timeout }` not honoured; `SCANNED_DIRECTORIES` named as data
 * counted as a walk.
 */
const WALKERS = new Set(['sourceFilesUnder', 'filesUnder'])
const TOP_LEVEL = new Set<string>(SCANNED_DIRECTORIES)
const TESTS = new Set(['it', 'test'])

const ITERATE = new Set(['flatMap', 'map', 'forEach', 'filter'])

/** `SCANNED_DIRECTORIES` walked — iterated by `for…of` or `.flatMap` and its kin; named as data (`new Set(…)`), it walks nothing. */
const iteratesTheTree = (node: ts.Identifier): boolean => {
  const parent = node.parent
  return (ts.isForOfStatement(parent) && parent.expression === node)
    || (ts.isPropertyAccessExpression(parent) && parent.expression === node && ITERATE.has(parent.name.text))
}

const isWalk = (node: ts.Node): boolean => {
  if (ts.isIdentifier(node) && node.text === 'SCANNED_DIRECTORIES') return iteratesTheTree(node)
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || !WALKERS.has(node.expression.text)) return false
  const [first] = node.arguments
  if (first === undefined) return false
  return !ts.isStringLiteral(first) || TOP_LEVEL.has(first.text)
}

const reaches = (node: ts.Node, names: ReadonlySet<string>): boolean => {
  let found = false
  const visit = (child: ts.Node): void => {
    if (found) return
    if (isWalk(child) || (ts.isIdentifier(child) && names.has(child.text))) { found = true; return }
    ts.forEachChild(child, visit)
  }
  visit(node)
  return found
}

/** The file's own top-level names that reach a walk, to a fixpoint. */
function walkingNames(source: ts.SourceFile): Set<string> {
  const declared: [string, ts.Node][] = []
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name !== undefined) declared.push([statement.name.text, statement])
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) if (ts.isIdentifier(declaration.name)) declared.push([declaration.name.text, declaration])
    }
  }
  const names = new Set<string>()
  for (let grew = true; grew;) {
    grew = false
    for (const [name, node] of declared) if (!names.has(name) && reaches(node, names)) { names.add(name); grew = true }
  }
  return names
}

/** `it(…)`, `test(…)`, `it.skip(…)`, `it.each([…])(…)` — the call whose arguments hold the test's body. */
const isTestCall = (node: ts.CallExpression): boolean => {
  const callee = node.expression
  if (ts.isIdentifier(callee)) return TESTS.has(callee.text)
  if (ts.isPropertyAccessExpression(callee)) return ts.isIdentifier(callee.expression) && TESTS.has(callee.expression.text) && callee.name.text !== 'each'
  return ts.isCallExpression(callee) && ts.isPropertyAccessExpression(callee.expression) && ts.isIdentifier(callee.expression.expression) && TESTS.has(callee.expression.expression.text)
}

const hasTimeout = (call: ts.CallExpression): boolean =>
  call.arguments.some((argument) => ts.isNumericLiteral(argument) || (ts.isObjectLiteralExpression(argument) && argument.properties.some((property) => property.name !== undefined && ts.isIdentifier(property.name) && property.name.text === 'timeout')))

const isDescribe = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) && ((ts.isIdentifier(node.expression) && node.expression.text === 'describe')
    || (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'describe'))

/** Each scan test with no explicit timeout of its own or its describe's: `line: name`. Empty when the file walks nothing. */
export function untimedScans(code: string, fileName = 'file.test.ts'): string[] {
  const source = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  if (!reaches(source, new Set())) return []
  const names = walkingNames(source)
  const found: string[] = []
  const visit = (node: ts.Node, timed: boolean): void => {
    if (ts.isCallExpression(node) && isDescribe(node)) {
      const inner = timed || hasTimeout(node)
      ts.forEachChild(node, (child) => { visit(child, inner) })
      return
    }
    if (ts.isCallExpression(node) && isTestCall(node)) {
      const body = node.arguments.find((argument) => ts.isArrowFunction(argument) || ts.isFunctionExpression(argument))
      if (body !== undefined && reaches(body, names) && !timed && !hasTimeout(node)) {
        const title = node.arguments[0]
        const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1
        found.push(`${String(line)}: ${title !== undefined && ts.isStringLiteral(title) ? title.text : '(a test)'}`)
      }
      return
    }
    ts.forEachChild(node, (child) => { visit(child, timed) })
  }
  visit(source, false)
  return found
}

/** Every test file under client/, server/ and shared/ — this guard is itself a whole-tree scan, and so it is timed. */
function testFiles(): string[] {
  return SCANNED_DIRECTORIES.flatMap((directory) => ts.sys.readDirectory(join(ROOT, directory), ['.ts', '.tsx'], ['**/node_modules/**'], ['**/*.test.ts', '**/*.test.tsx']))
}

describe('a test that walks the source tree has an explicit timeout', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('every scan test in client/, server/ and shared/ carries one', () => {
    const untimed = testFiles().flatMap((file) => untimedScans(readFileSync(file, 'utf8'), file).map((entry) => `${relative(ROOT, file).split(sep).join('/')}:${entry}`))
    expect(untimed, 'A test walks the source tree on vitest\'s default 5 s: give it `}, 60_000)` and the PLAN-1 comment, or its describe `{ timeout: 60_000 }`.').toEqual([])
  }, 60_000)

  it('reads what it claims to — a direct walk, a walk through a helper, a sub-folder, a timed describe, a fixture beside a scan', () => {
    const helper = `
      const FILES = SCANNED_DIRECTORIES.flatMap((d) => sourceFilesUnder(d))
      const findAll = () => FILES.map((f) => f)
      describe('x', () => {
        it('scans through the helper', () => { expect(findAll()).toEqual([]) })
        it('a fixture', () => { expect(1).toBe(1) })
        it('timed', () => { findAll() }, 60_000)
      })`
    expect(untimedScans(helper)).toEqual(['5: scans through the helper'])
    expect(untimedScans(`it('walks server', () => { sourceFilesUnder('server') })`)).toEqual(['1: walks server'])
    expect(untimedScans(`it('a sub-folder only', () => { sourceFilesUnder('server/domain/stats') })`)).toEqual([])
    expect(untimedScans(`const TOP = new Set(SCANNED_DIRECTORIES)\nit('the directories as data', () => { expect(TOP.has('client')).toBe(true) })`)).toEqual([])
    expect(untimedScans(`it('iterates the tree', () => { for (const d of SCANNED_DIRECTORIES) read(d) })`)).toEqual(['1: iterates the tree'])
    expect(untimedScans(`describe('d', { timeout: 60_000 }, () => { it.each([1])('each %i', () => { filesUnder(dir, ['.ts']) }) })`)).toEqual([])
    expect(untimedScans(`describe('d', () => { it.each([1])('each %i', () => { filesUnder(dir, ['.ts']) }) })`)).toEqual(['1: each %i'])
  })
})
