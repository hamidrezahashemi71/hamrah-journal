import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { TIP_REASONS } from '../lessons/triggers.ts'
import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from '../source-files.ts'

/**
 * **A reason for a tip is data, never a branch** (MENTOR-1B; scope-warden's condition, rule 7's way). How each reason is
 * treated is one row of `TIP_REASON_RULES` (`reasons.ts`); `selectTip` reads the row and never asks which reason it is.
 * So a reason's code written by hand — `reason === 'ROTATION'`, `case 'AFTER_LOSS':` — is a leak anywhere but the
 * places that declare the codes or turn the day's facts into them. A new reason is then a row, and nothing else moves.
 *
 * Read from the code's AST, so prose in comments is free; tests and `server/test-support/` are exempt for the reason
 * `no-kind-literals.test.ts` gives (a test is about the reason it names). Its blind spots are that guard's too:
 * concatenation, unquoted object keys (`{ AFTER_LOSS: … }` — how `fired.ts` maps facts to codes) and case games.
 */
const SANCTIONED = [
  'shared/lessons/triggers.ts', // the registry declares the codes
  'shared/tips/reasons.ts', // the one table of how each is treated
  'server/domain/tips/fired.ts', // the day's facts turned into codes — GREEN_DAY_CLOSE is the review's
]

const isExempt = (path: string): boolean =>
  SANCTIONED.includes(path) || path.endsWith('.test.ts') || path.endsWith('.test.tsx') || path.startsWith('server/test-support/')

const REASON = new RegExp(String.raw`^(${TIP_REASONS.join('|')})$`)

function leaksIn(path: string): string[] {
  const source = ts.createSourceFile(path, readFileSync(join(ROOT, path), 'utf8'), ts.ScriptTarget.Latest, true)
  const leaks: string[] = []
  const visit = (node: ts.Node): void => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && REASON.test(node.text)) {
      leaks.push(`${path}:${String(source.getLineAndCharacterOfPosition(node.getStart()).line + 1)} names the reason '${node.text}'`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return leaks
}

describe('no reason for a tip is branched on outside its table', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('finds a reason’s code written by hand only where the codes are declared or derived', () => {
    const files = SCANNED_DIRECTORIES.flatMap((directory) => sourceFilesUnder(directory)).filter((path) => !isExempt(path))
    expect(files.flatMap(leaksIn)).toEqual([])
  }, 60_000)

  it('still sees the codes where they are sanctioned — the guard reads what it claims to', () => {
    expect(leaksIn('shared/lessons/triggers.ts').length).toBeGreaterThan(0)
  })
})
