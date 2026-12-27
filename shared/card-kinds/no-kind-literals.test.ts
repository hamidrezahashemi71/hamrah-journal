import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from '../source-files.ts'
import { CARD_KIND_IDS } from './types.ts'

/**
 * **The guard that keeps the registry a registry — widened, on day 9, to the server.**
 *
 * ARCHITECTURE.md §3's binding rule is enforced two ways, and until today only one of them
 * existed in code:
 *
 * - **Branching** on a kind (`switch (kind)`, `kind === '…'`) is an ESLint `no-restricted-syntax`
 *   error everywhere but the two sanctioned locations (D-011). That has held since day 1.
 * - **Naming** a kind — the bare string `'RESULT'` in a query, a class name, a fixture, a
 *   condition — was never checked by anything. Day 6 "proved by grep" that `client/` was clean,
 *   but that was a person running a command once, and it never covered `server/` at all. So
 *   `server/repository/cards.ts` had been selecting `WHERE kind = 'RESULT'` since **day 3**, on
 *   the balance path, through every one of those green runs.
 *
 * Fixing that one query without this test would leave the next one free to arrive. A rule nothing
 * checks is a rule that decays, and this is the one that decays first under time pressure.
 *
 * ## Why the TypeScript AST rather than a regex
 *
 * `shared/schemas/card.ts` quotes `'RESULT'` and `'ANALYSIS','TRADE'` inside a doc comment that
 * reproduces the DDL's CHECK constraints — legitimate prose that explains why the file is built
 * the way it is. A regex over the file text flags it, and the only ways out are to reword correct
 * documentation or to add a suppression comment. Both teach the next person that this guard is
 * something to work around.
 *
 * `ts.createSourceFile` has no comments in it by construction, so the guard reads the *code* and
 * stays out of the prose. It also catches the literal where it actually hid — inside a template
 * string building SQL — which is the one place a naive "quoted word" regex is least reliable.
 *
 * `typescript` is already a devDependency (D-013); this adds nothing to install.
 */

/**
 * Where naming a kind is legitimate. Every entry is a rule, not a waiver for a file that happened
 * to fail — if this list grows, the registry is leaking and the entry is the evidence.
 */
const SANCTIONED = [
  // ARCHITECTURE.md §3: the registry declares the kinds; this is where they are written down.
  'shared/card-kinds/',
  // §3's second sanctioned location: the client's kind -> { Form, View } map.
  'client/features/cards/kinds/index.ts',
]

/**
 * **Words that spell a kind's id and are not the kind** (LIVE-1, 0057): `#live`'s id is `LIVE`, which an account type
 * and the executor's heartbeat mode spelled first. Exact — a file and the whole literal — so the kind named anywhere
 * else in those files is still caught; and asserted below, so an entry that stops matching leaves this list.
 */
const HOMONYMS: readonly { readonly path: string; readonly text: string; readonly is: string }[] = [
  { path: 'shared/schemas/primitives.ts', text: 'LIVE', is: 'an account type: a live account, against a demo one' },
  { path: 'shared/executor/protocol.ts', text: 'LIVE', is: "the executor's heartbeat mode: it sends, against DRY_RUN" },
  { path: 'client/features/accounts/AccountFields.tsx', text: 'LIVE', is: "an account type, the form's option" },
  { path: 'shared/schemas/chart-level.ts', text: 'NOTE', is: "a chart level's kind (0089, CHART-1): a note drawn on his chart, beside resistance, support and zone" },
  { path: 'shared/scan/schema.ts', text: 'LIVE', is: 'the market snapshot file’s status (SCAN-1): MetaTrader on this login, against NOT_CONNECTED and ENDED' },
  { path: 'shared/scan/state.ts', text: 'LIVE', is: 'the market snapshot file’s status, as the composer writes it' },
  { path: 'shared/scan/plan-block.ts', text: 'HAMRAH-PLAN', is: 'the same header line, as the reader looks for it' },
  { path: 'shared/scan/plan-block-refusal.ts', text: 'HAMRAH-PLAN', is: 'the header line a file of the plan folder is refused for not having (SCAN-2, D-1270)' },
  { path: 'client/features/scan/locale/en.ts', text: 'HAMRAH-PLAN', is: 'the header line of a block copied from the chat (SCAN-2), as his consent line names it' },
  { path: 'client/features/scan/locale/fa.ts', text: 'HAMRAH-PLAN', is: 'the header line of a block copied from the chat (SCAN-2), as his consent line names it' },
]
const isHomonym = (path: string, text: string): boolean => HOMONYMS.some((one) => one.path === path && one.text === text)

/**
 * Tests are exempt, and deliberately so.
 *
 * A test that asserts a RESULT card moves the balance is *about* RESULT — naming it is the entire
 * point, and reading the kind out of the registry instead would leave the test agreeing with the
 * registry by construction rather than checking it. SPEC.md §6 is explicit: write expected values
 * by hand first, because "a fixture generated by the implementation only proves the implementation
 * agrees with itself".
 *
 * `server/test-support/` is fixtures — the same argument, one file over.
 */
const isTestFile = (path: string): boolean =>
  path.endsWith('.test.ts') ||
  path.endsWith('.test.tsx') ||
  // Playwright's convention. `e2e/` is not in SCANNED_DIRECTORIES today, so this matches nothing
  // yet — it is here so that adding that directory to the scan does not light up every spec at
  // once and get the whole guard disabled in a hurry. `data-integrity-reviewer` spotted the trap.
  path.endsWith('.spec.ts') ||
  path.startsWith('server/test-support/')

// `server/db/migrations/*.sql` needs no exemption: the walk in `shared/source-files.ts` reads
// `.ts`/`.tsx` only, and its note says why that is the right boundary for this guard.

/**
 * Every piece of literal *text* in a file: plain strings, each fixed chunk of a template, and
 * regular expressions.
 *
 * Template chunks matter as much as strings — `` `… WHERE kind = 'RESULT' …` `` is a
 * `TemplateHead` followed by a `TemplateTail`, and the leak this test was written for lived in
 * exactly that shape. Regexes are here because `data-integrity-reviewer` demonstrated that
 * `/RESULT/` slipped straight through the first version: a `RegularExpressionLiteral` is its own
 * node kind, so a walk that visits only strings never sees it.
 */
function literalTextIn(source: ts.SourceFile): string[] {
  const texts: string[] = []

  const visit = (node: ts.Node): void => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isRegularExpressionLiteral(node)
    ) {
      texts.push(node.text)
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  return texts
}

/**
 * A kind id as it would appear when written by hand: a whole word, so `NOTES`, `RESULTS` or a
 * column called `note_id` are not mistaken for one.
 *
 * Built from `CARD_KIND_IDS`, so a fifth kind is covered the moment it is registered and this
 * file needs no edit — which is the same promise §3 makes about everything else.
 *
 * ## What this deliberately does NOT catch
 *
 * `data-integrity-reviewer` probed the guard and found four shapes that evade it. Naming them
 * here, because a guard whose docstring claims more than it delivers is worse than a narrow one
 * honestly described:
 *
 * - **Concatenation** — `'RES' + 'ULT'`. Inherent to any literal-text scan; catching it needs
 *   constant folding, which is a type-checker's job, not a test's.
 * - **Unquoted object keys** — `{ RESULT: 1 }`. An `Identifier`, not a literal.
 * - **Case** — `'result'.toUpperCase()`. Matching case-insensitively would be the obvious fix and
 *   is rejected on purpose: `result` is an ordinary English word that appears in error copy and
 *   comments, so the guard would start failing on prose. It would also flag every `#result` and
 *   `kind-result`, which are the registry's own derived forms. A lowercase string is not a usable
 *   kind id anywhere — `isCardKindId('result')` is false, and a test says so — so the leak it
 *   would catch is not a *functional* one.
 * - **Character arithmetic** — `String.fromCharCode(…)`. Not a shape anyone reaches for by
 *   accident, and the guard exists for accidents.
 *
 * Each of those takes deliberate effort to write. The defect this guard is for — the one that sat
 * in `server/repository/cards.ts` for six days — is the one someone writes without thinking.
 */
const KIND_PATTERN = new RegExp(String.raw`\b(${CARD_KIND_IDS.join('|')})\b`)

interface Leak {
  path: string
  text: string
}

function findLeaks(): Leak[] {
  const leaks: Leak[] = []

  for (const directory of SCANNED_DIRECTORIES) {
    for (const path of sourceFilesUnder(directory)) {
      if (isTestFile(path)) continue
      if (SANCTIONED.some((prefix) => path.startsWith(prefix))) continue

      const source = ts.createSourceFile(
        path,
        readFileSync(join(ROOT, path), 'utf8'),
        ts.ScriptTarget.Latest,
        /* setParentNodes */ false,
        path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      )

      for (const text of literalTextIn(source)) {
        if (KIND_PATTERN.test(text) && !isHomonym(path, text)) leaks.push({ path, text })
      }
    }
  }

  return leaks
}

describe('no card kind is named outside the registry', () => {
  it('finds no kind id in any string or template in client/, server/ or shared/', () => {
    const leaks = findLeaks()

    expect(
      leaks.map((leak) => `${leak.path}: ${JSON.stringify(leak.text)}`),
      'A card kind is named outside shared/card-kinds/ (ARCHITECTURE.md §3). Read the behaviour ' +
        'off the registry instead — add a field to CardKindDefinition if none says what you need.',
    ).toEqual([])
    // A whole-tree AST walk: the same allowance as `no-float-money.test.ts`'s, for the same reason (EXEC-1, D-711).
  }, 60_000)

  /** Each homonym is still a literal of its file — an entry that matches nothing any more is stale and leaves the list. */
  it('keeps no homonym that no longer occurs', () => {
    for (const { path, text } of HOMONYMS) {
      const source = ts.createSourceFile(path, readFileSync(join(ROOT, path), 'utf8'), ts.ScriptTarget.Latest, false, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
      expect(literalTextIn(source), `${path} no longer holds ${JSON.stringify(text)}`).toContain(text)
    }
  })

  /**
   * A guard that cannot fail is not a guard, and this one is more machinery than most — an AST
   * walk, a word-boundary pattern, two exemption lists. Any of those could be quietly wrong in a
   * way that makes it pass forever.
   *
   * So: prove the detector fires, on the exact shape the real defect had — a kind id inside a
   * template literal building SQL, which is what `server/repository/cards.ts` carried from day 3
   * until today.
   */
  it('detects a kind id hidden inside a template literal, the way the real one was', () => {
    const offending = ts.createSourceFile(
      'sample.ts',
      'const COLUMNS = "id"\nconst q = `SELECT ${COLUMNS} FROM cards WHERE kind = \'RESULT\'`\n',
      ts.ScriptTarget.Latest,
      false,
      ts.ScriptKind.TS,
    )

    expect(literalTextIn(offending).some((text) => KIND_PATTERN.test(text))).toBe(true)
  })

  /** And the regex shape, which the first version of this guard let straight through. */
  it('detects a kind id in a regular expression literal', () => {
    const offending = ts.createSourceFile(
      'sample.ts',
      'export const isMoneyCard = (kind: string) => /RESULT/.test(kind)\n',
      ts.ScriptTarget.Latest,
      false,
      ts.ScriptKind.TS,
    )

    expect(literalTextIn(offending).some((text) => KIND_PATTERN.test(text))).toBe(true)
  })

  /** And that it stays out of the prose, which is the whole reason it walks the AST. */
  it('ignores a kind id that appears only in a comment', () => {
    const documented = ts.createSourceFile(
      'sample.ts',
      "/** CHECK ( kind = 'RESULT' AND profit_minor >= 0 ) — see SPEC.md §3. */\nexport const x = 1\n",
      ts.ScriptTarget.Latest,
      false,
      ts.ScriptKind.TS,
    )

    expect(literalTextIn(documented).some((text) => KIND_PATTERN.test(text))).toBe(false)
  })

  /** The scan must actually be reading files — an empty sweep would pass silently. */
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('scans a meaningful number of files', () => {
    const scanned = SCANNED_DIRECTORIES.flatMap(sourceFilesUnder).filter(
      (path) => !isTestFile(path) && !SANCTIONED.some((prefix) => path.startsWith(prefix)),
    )

    expect(scanned.length).toBeGreaterThan(30)
  }, 60_000)
})
