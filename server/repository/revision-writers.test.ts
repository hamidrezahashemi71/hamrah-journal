import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../shared/source-files.ts'

/**
 * **Every write to a card goes through the one append helper** (FIELD-1E, D-602) — the risk the owner named: a save path
 * that changes a card and leaves no line in its history.
 *
 * This walks the server's source for **every SQL string that writes a card, its images or a plan's closure**, and
 * requires the file holding it to call `appendRevision` — or to be named on `EXEMPT` with the reason it writes no
 * revision. And `EXEMPT` is itself asserted: an entry whose file no longer writes is stale, so the list cannot rot
 * into a set of names nobody checks (owner's addition to the plan). A new writer file cannot land without one or the
 * other. Per file, not per statement — `card-revisions.integration.test.ts` and the route tests prove each path's
 * revision and actor at run time.
 *
 * The TypeScript AST rather than a grep, as `cards-visibility.test.ts` explains: the doc comments name these statements
 * in prose, and a guard that flags prose teaches people to reword prose.
 */
const WRITE = /\b(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM)\s+(?:cards|card_images|plan_closures)\b/i

/** The files that write one of the three tables and append no revision — each a decision of the write-path table. */
const EXEMPT: Readonly<Record<string, string>> = {
  'server/repository/card-star.ts': '★ is not a card edit (D-594) — the owner ruled tags and stars out of the history',
  'server/repository/card-tack.ts': '«سنجاق» is not a card edit (DAY-PIN-1, D-1117) — the day’s mark, as ★ is',
  'server/repository/card-feed-place.ts': 'where he moved a card to in its day’s list — structure, not an edit, as ★ (FEED-MOVE-1, D-1179); a time he edits is `updateCard`’s own line',
  'server/repository/plan-chart.ts': '«نمایش روی چارت» is not a card edit (D-961) — presentation, as ★ is: what the chart shows, not what happened',
  'server/repository/plan-trigger.ts': '«تریگر زد» is his press, not a card edit (UX-8 A2, D-978) — the stamp is on the card itself, and the export’s triggered_at',
  'server/repository/deleted-cards.ts': 'the bin: a delete or a restore is not a field change, and a card destroyed for good takes its history (cascade)',
  'server/repository/day-deletion.ts': 'a day’s cards to the bin — the bin, as above',
  'server/repository/scenario-groups.ts': 'the either/or pairing (`scenario_group_id`) — not a line of the history, by the write-path table',
  'server/repository/card-build.ts': 'clears a built plan’s derivation inside `updateCard`’s own write, whose revision records the side or symbol change; the derivation is not watched (PLAN-3)',
  'server/test-support/cards-before-0026.ts': 'test support: rows written raw into an older schema, which has no history table',
  'server/test-support/cards-before-0079.ts': 'test support: rows written raw into a journal before 0079 — the chain`s newest link, as cards-before-0026.ts',
  'server/test-support/cards-before-0087.ts': 'test support: rows written raw into a journal before 0087 — one link on from cards-before-0079.ts',
  'server/test-support/cards-before-0091.ts': 'test support: rows written raw into a journal before 0091 — one link on from cards-before-0087.ts',
  'server/test-support/cards-before-0096.ts': 'test support: rows written raw into a journal before 0096 — one link on from cards-before-0091.ts',
  'server/db/post-steps.ts': '0054’s and 0067’s backfills: a column the migration adds, filled once — the symbol of the answer the journal already held (D-871), each card’s reference id (D-975) — not an edit of his',
  'server/repository/card-marks.ts': 'his marks on the text — presentation, not an edit, as ★ (READ-1, 0058)',
  'server/repository/card-autosave.ts': 'the editor’s autosave: the text between two seals is not history — the seal (`updateCard`, diffed by `revisionBefore`) records it in one row (NOTE-1A, D-966)',
  'server/repository/card-attachments.ts': 'a card drawn under another — structure, not an edit, as ★ (LIVE-1, AMENDMENT A); the link a drop sets is written by its own writer, which appends',
}

function sqlStrings(source: ts.SourceFile): string[] {
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) found.push(node.text)
    if (ts.isTemplateExpression(node)) found.push([node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(' '))
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

function callsAppendRevision(source: ts.SourceFile): boolean {
  let calls = false
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'appendRevision') calls = true
    ts.forEachChild(node, visit)
  }
  visit(source)
  return calls
}

const files = sourceFilesUnder('server')
  .filter((file) => !/\.test\.ts$/.test(file))
  .map((file) => ({ file, source: ts.createSourceFile(file, readFileSync(join(ROOT, file), 'utf8'), ts.ScriptTarget.Latest, true) }))
const writers = files.filter(({ source }) => sqlStrings(source).some((sql) => WRITE.test(sql)))

describe('every write to a card goes through appendRevision', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('finds the writers at all — a walk that found none would pass everything', () => {
    expect(writers.map(({ file }) => file)).toEqual(expect.arrayContaining(['server/repository/cards.ts', 'server/repository/card-images.ts', 'server/repository/plan-closures.ts']))
  }, 60_000)

  it('has each writing file call appendRevision, or say on EXEMPT why it does not', () => {
    const unaccounted = writers.filter(({ file, source }) => !callsAppendRevision(source) && !(file in EXEMPT)).map(({ file }) => file)
    expect(unaccounted, 'a file writes a card, its images or a closure without a revision — call appendRevision, or name it on EXEMPT with the reason').toEqual([])
  }, 60_000)

  it('keeps EXEMPT honest: every entry still writes, and none also appends', () => {
    const writing = new Map(writers.map(({ file, source }) => [file, callsAppendRevision(source)]))
    expect(Object.keys(EXEMPT).filter((file) => !writing.has(file)), 'an exempt file that no longer writes — remove its entry').toEqual([])
    expect(Object.keys(EXEMPT).filter((file) => writing.get(file) === true), 'an exempt file that appends after all — remove its entry').toEqual([])
  }, 60_000)

  it('leaves the restore’s writes to the repository, which takes its rows as recorded (AS_RECORDED)', () => {
    expect(writers.map(({ file }) => file).filter((file) => file.startsWith('server/backup/'))).toEqual([])
  }, 60_000)
})
