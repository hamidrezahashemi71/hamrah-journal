import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { BLANK_FILL_COLUMNS } from '../../shared/day-sync/proposal.ts'
import { PLAN_WRITE_ONCE_COLUMNS } from '../../shared/schemas/plan-rules.ts'
import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'
import { STOP_FILL_COLUMNS } from './card-stops.ts'

/**
 * **Whatever writes a card's text keeps his marks fitting it** (READ-1, `scope-warden`'s must-fix). The marks are runs
 * of `body` (`shared/text-marks/marks.ts`), so a write that changed the text and not the marks would leave them on the
 * wrong words — or past the end, which `CardSchema` refuses as a crash on the next read. This walks every SQL statement
 * in the server that writes `cards` (the AST, not prose) and finds each that can write `body`: one naming it, or one
 * built from the whole column list. Each such file must be on `WRITERS` with how the marks follow — today `cards.ts`
 * alone: `createCard` writes a row whole, its marks with its text, and `updateCard` moves them with an edit
 * (`withMarksFollowing`). Red-proof: an `UPDATE cards SET body = ?` added to `card-star.ts` turns this red.
 *
 * **A column named by a variable** (`UPDATE cards SET ${column} = ?`) names no `body` in its text, so each such write is
 * listed in `DYNAMIC` with the constant list its variable ranges over, and no list may hold `body` — the blind spot
 * `data-integrity-reviewer` found on READ-1. Red-proofs: `'body'` added to `BLANK_FILL_COLUMNS`, or a new
 * `SET ${column}` write not listed, turns the second test red.
 */
const WRITERS: Readonly<Record<string, string>> = {
  'server/repository/card-autosave.ts': 'the editor’s autosave writes the text with its marks and paragraphs, all three as the editor holds them, and only on the text it read (NOTE-1A, D-966)',
  'server/repository/cards.ts': 'createCard writes the whole row, marks and paragraphs with text; updateCard moves them with an edit of the text (withTextFollowing)',
}

/** `file#variable` → the constant list the variable's columns come from. */
const DYNAMIC: Readonly<Record<string, readonly string[]>> = {
  'server/repository/card-build.ts#PLAN_WRITE_ONCE_COLUMNS': PLAN_WRITE_ONCE_COLUMNS,
  'server/repository/card-link.ts#column': BLANK_FILL_COLUMNS,
  'server/repository/card-stops.ts#column': STOP_FILL_COLUMNS,
}

const WRITE = /\b(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE)\s+cards\b/i
/** The column lists that stand for every column — `body` among them. */
const WHOLE_ROW = ['COLUMNS', 'COLUMN_PLACEHOLDERS', 'UPDATE_ASSIGNMENTS']

function writesBody(path: string, dynamic: string[] = []): boolean {
  const source = ts.createSourceFile(path, readFileSync(join(ROOT, path), 'utf8'), ts.ScriptTarget.Latest, true)
  let found = false
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (WRITE.test(node.text) && /\bbody\b/.test(node.text)) found = true
    } else if (ts.isTemplateExpression(node)) {
      const text = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(' ')
      const spans = node.templateSpans.map((span) => span.expression.getText(source))
      if (WRITE.test(text) && (/\bbody\b/.test(text) || spans.some((span) => WHOLE_ROW.includes(span)))) found = true
      // A column set from a variable: the span right after `SET`, by the name it starts with.
      node.templateSpans.forEach((span, index) => {
        const before = index === 0 ? node.head.text : (node.templateSpans[index - 1]?.literal.text ?? '')
        const name = span.expression.getText(source).split(/[.(\s]/)[0] ?? ''
        if (WRITE.test(text) && /\bSET\s*$/i.test(before) && !WHOLE_ROW.includes(name)) dynamic.push(`${path}#${name}`)
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

describe('who writes a card’s text', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('is cards.ts, where his marks and paragraphs follow it, and the editor’s autosave, which writes all three', () => {
    const writing = sourceFilesUnder('server')
      .filter((path) => !path.endsWith('.test.ts') && !path.startsWith('server/test-support/'))
      .filter((path) => writesBody(path))
    expect(writing).toEqual(Object.keys(WRITERS))
  }, 60_000)

  it('never through a column named by a variable: each such write is listed, and its list holds no `body`', () => {
    const dynamic: string[] = []
    for (const path of sourceFilesUnder('server').filter((one) => !one.endsWith('.test.ts') && !one.startsWith('server/test-support/'))) writesBody(path, dynamic)
    expect([...new Set(dynamic)].sort()).toEqual(Object.keys(DYNAMIC).sort())
    expect(Object.entries(DYNAMIC).filter(([, columns]) => columns.includes('body')).map(([key]) => key)).toEqual([])
  }, 60_000)
})
