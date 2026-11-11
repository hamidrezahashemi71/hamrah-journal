import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from './source-files.ts'

/**
 * **No domain number may treat "not there" as zero.** The third member of the AST guard family.
 *
 * D-097, D-101 and D-102 were one defect in three disguises — *absence encoded as a value that is
 * legal in the domain*. D-102 is the plainest: `MonthPage` handed the risk form
 * `view.data?.balance_minor ?? 0` while the month request was in flight, and a prop account can
 * genuinely sit at zero, so "the balance has not loaded" and "the account is empty" became the same
 * number. Every layer below accepted it, because it was valid. A person in a browser found it.
 *
 * This bans the shape rather than hoping to recognise the next instance: `?? 0`, `|| 0`, `?? ''`,
 * `|| ''` (and their `=` forms) where the left side is a domain number — anything named with the
 * four integer suffixes the float guard already knows (`_minor`, `_scaled`, `_bp`, `_hundredths`, in
 * either case convention), or a balance. Whether the absence should be null, a refusal, or a throw is
 * a question with a different answer each time. Zero is never the answer by default.
 *
 * ## Why these operands and not every `?? 0`
 *
 * `counts.get(day) ?? 0` is a day with no cards, and zero is exactly right. `image.width ?? 0` is a
 * layout hint. A guard that flagged those would be arguing with correct code — which is how guards
 * get switched off (D-080). The suffix is what makes a number *checkable*, which is most of why
 * CLAUDE.md rule 1 requires it.
 *
 * Tests are scanned, as in the float guard: a test that fills absence with zero is computing its
 * expected value from the same mistake.
 */

/** The four integer suffixes, or a balance. Underscores stripped, so both conventions are one rule. */
function isDomainNumberName(name: string): boolean {
  const normalised = name.toLowerCase().replaceAll('_', '')
  return /(?:minor|scaled|bp|hundredths)$/.test(normalised) || normalised.startsWith('balance')
}

/**
 * The name an operand is referred to by — through parentheses, `!` and `as`, and through a call, so
 * `parseRiskPctBp(text) ?? 0` counts: a parser returning null *is* the absence, and filling it with
 * zero is the same decision as filling a variable.
 */
function nameOf(node: ts.Node): string | null {
  if (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node)) {
    return nameOf(node.expression)
  }
  if (ts.isIdentifier(node)) return node.text
  if (ts.isPropertyAccessExpression(node)) return node.name.text
  if (ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)) {
    return node.argumentExpression.text
  }
  if (ts.isCallExpression(node)) return nameOf(node.expression)
  return null
}

/** `0` (by value, so `0.0` too) or an empty string — the two stand-ins absence gets dressed as. */
function isAbsenceFiller(node: ts.Node): boolean {
  if (ts.isNumericLiteral(node)) return Number(node.text) === 0
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text === ''
  return false
}

/** Read through a name rather than `node.operatorToken.kind` — see `operatorOf` in the float guard. */
function operatorOf(node: ts.BinaryExpression): ts.SyntaxKind {
  const { kind: operator } = node.operatorToken
  return operator
}

const FALLBACK_OPERATORS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
])

interface Finding {
  path: string
  code: string
}

function findInSource(path: string, source: ts.SourceFile): Finding[] {
  const findings: Finding[] = []

  const visit = (node: ts.Node): void => {
    if (
      ts.isBinaryExpression(node) &&
      FALLBACK_OPERATORS.has(operatorOf(node)) &&
      isAbsenceFiller(node.right)
    ) {
      const name = nameOf(node.left)
      if (name !== null && isDomainNumberName(name)) {
        findings.push({ path, code: node.getText(source).replaceAll(/\s+/g, ' ') })
      }
    }
    ts.forEachChild(node, visit)
  }

  visit(source)
  return findings
}

function parse(path: string, text: string): ts.SourceFile {
  return ts.createSourceFile(
    path,
    text,
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
}

/**
 * **Two sanctioned expressions, each with the reason it cannot persist.** Matched by exact code, so
 * a sanction covers one expression and not a file, and a sanction whose code no longer exists fails
 * the test below — an allow-list that outlives what it allowed is how a guard quietly widens.
 */
const SANCTIONED: readonly { path: string; code: string; why: string }[] = [
  {
    path: 'client/features/cards/risk/editFor.ts',
    code: 'parseRiskPctBp(text) ?? 0',
    why:
      'the recomputation reducer needs a number while the Risk % box is being retyped, and the box ' +
      'holding the caret keeps its own empty text, so nothing false is on screen. The save-time ' +
      'meaning of that empty box is refused by blankRiskError in PlanForm, so the zero never persists.',
  },
  {
    path: 'client/features/cards/risk/editFor.ts',
    code: 'parseRiskMoneyMinor(text) ?? 0',
    why:
      'the same reducer, the money box. The money figure itself is never stored, but the zero it ' +
      'produces DOES persist: it sets riskPctBp to 0, the Risk % box re-renders as a visible 0.00, and ' +
      'a plan saved like that stores 0%. That is allowed by design — a zero shown on screen before ' +
      'save is a value he can read and correct, not an absence hidden behind a number — and ' +
      'PositionForm.test.ts pins it. (Corrected after data-integrity-reviewer, 11c′: this used to ' +
      'say the zero was never stored.)',
  },
]

const isSanctioned = (finding: Finding): boolean =>
  SANCTIONED.some((entry) => entry.path === finding.path && entry.code === finding.code)

function findAll(): Finding[] {
  return SCANNED_DIRECTORIES.flatMap(sourceFilesUnder).flatMap((path) =>
    findInSource(path, parse(path, readFileSync(join(ROOT, path), 'utf8'))),
  )
}

describe('no domain number treats absence as zero', () => {
  /**
   * **A whole-tree scan gets a whole-tree timeout** (PLAN-1, 2026-10-13) — `literal-rule.test.ts`'s 60 s, for its reason.
   * This parses every source file in three directories, and under the unit run's parallel workers it had been taking
   * 4.3 s of vitest's default 5 s; the forty files PLAN-1 added took it past, and it then failed two runs in three
   * with "timed out" — a red gate with no finding in it. Alone it still runs in under two seconds. The time allowed
   * is not what the test asserts: the list it compares with `[]` is unchanged.
   */
  it('finds none in client/, server/ or shared/ outside the sanctioned expressions', () => {
    expect(
      findAll()
        .filter((finding) => !isSanctioned(finding))
        .map((finding) => `${finding.path}: ${finding.code}`),
      'A missing money, price, rate, volume or balance is being filled with a zero or an empty ' +
        'string. Decide what the absence means — null, a refusal, or a throw for a state that ' +
        'cannot happen — and say it. See ARCHITECTURE.md, the standing note on recorded decisions.',
    ).toEqual([])
  }, 60_000)

  /** The same whole-tree scan, so the same 60 s (FIELD-2, D-632): at the default 5 s it timed out twice in the gate. */
  it('has no sanction left over for an expression that no longer exists', () => {
    const findings = findAll()
    for (const entry of SANCTIONED) {
      expect(
        findings.some((finding) => finding.path === entry.path && finding.code === entry.code),
        `stale sanction: ${entry.path}: ${entry.code}`,
      ).toBe(true)
    }
  }, 60_000)

  /** Proven to fire — D-102's exact line first, because it is the one this guard was written for. */
  it.each([
    { why: "D-102's exact shape", code: 'const b = view.data?.balance_minor ?? 0' },
    { why: 'a money column', code: 'const p = card.profit_minor ?? 0' },
    { why: 'the || form', code: 'const t = total_minor || 0' },
    { why: 'an empty-string stand-in', code: 'const s = entry_price_scaled ?? ""' },
    { why: 'a bare balance', code: 'const b = balance ?? 0' },
    { why: 'camelCase, assigning form', code: 'riskPctBp ??= 0' },
    { why: 'a parser returning null', code: 'const r = parseRiskPctBp(text) ?? 0' },
    { why: 'through ! and parentheses', code: 'const l = (card.loss_minor!) ?? 0' },
    { why: 'a zero written as 0.0', code: 'const v = volume_lots_hundredths ?? 0.0' },
  ])('detects $why: $code', ({ code }) => {
    expect(findInSource('sample.ts', parse('sample.ts', code))).not.toEqual([])
  })

  /** And stays out of the correct code that looks similar. */
  it.each([
    { why: 'a count, where zero is the truth', code: 'const count = counts.get(day) ?? 0' },
    { why: 'a layout hint', code: 'const w = entry.image.width ?? 0' },
    { why: 'text, not a number', code: "const body = card?.body ?? ''" },
    { why: 'absence kept as null', code: 'const b = view.data?.balance_minor ?? null' },
    { why: 'a real fallback value', code: 'const s = card.stop_price_scaled ?? draft.stopScaled' },
    { why: 'a comment', code: '/** was `balance_minor ?? 0` — see D-102 */\nexport const x = 1' },
  ])('leaves $why alone: $code', ({ code }) => {
    expect(findInSource('sample.ts', parse('sample.ts', code))).toEqual([])
  })

  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('scans a meaningful number of files', () => {
    expect(SCANNED_DIRECTORIES.flatMap(sourceFilesUnder).length).toBeGreaterThan(80)
  }, 60_000)

  /**
   * ## What this deliberately does NOT catch
   *
   * - **A zero arriving through a variable** — `const none = 0; x_minor ?? none`. Constant
   *   propagation is a type-checker's job, as in the float guard.
   * - **Absence filled with a non-zero default** — `card.risk_pct_bp ?? base.riskPctBp`. Sometimes
   *   right (a seed for a new form), sometimes the same defect with a different number in it; the
   *   shape cannot tell which, and a guard that guessed would be wrong in both directions.
   * - **A name without a suffix** — `const size = lots ?? 0`. Inherent to a suffix-based rule.
   *
   * None of these is what someone writes without thinking. `?? 0` on a `_minor` is.
   */
  it('is honest about its limits', () => {
    expect(findInSource('sample.ts', parse('sample.ts', 'const none = 0\nconst b = x_minor ?? none'))).toEqual([])
  })
})
