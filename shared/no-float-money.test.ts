import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * **The guard `SPEC.md` §6 has promised since day 1 and nobody had written.**
 *
 * `SPEC.md` §6 lists "no float arithmetic on `_minor` identifiers" among the guard tests, and
 * `ARCHITECTURE.md` §7 repeats it. Only the *kind-literal* half was ever built — D-062, on day 9.
 * There was no source scan for float arithmetic on money anywhere in the repo, through every green
 * run from day 1 to day 10. That is the same shape as the defect D-062 was written for: a rule the
 * documents assert, nothing checks, and which therefore decays.
 *
 * Phase 2 is what makes it urgent rather than tidy. Money was the only scaled integer in the
 * codebase; today there are four, and the new ones arrive in the one place a float is most tempting
 * — a calculator whose inputs a person typed as `4394.12` and `1.00%`.
 *
 * ## The four suffixes
 *
 * | suffix | what it holds | scale |
 * |---|---|---|
 * | `_minor` | money | 100 — cents |
 * | `_scaled` | an instrument price | the instrument's `price_scale`: XAUUSD 100, EURUSD 100000 |
 * | `_bp` | a rate — a risk percentage, an R:R | 10000 — basis points |
 * | `_hundredths` | a trade volume in lots | 100 — `1` is 0.01 lot |
 *
 * All four are integers end to end, and matched in both `snake_case` and `camelCase` — the codebase
 * uses `profit_minor` on a row and `balanceAfterMinor` on a prop for the same number, so a guard
 * that saw only one of those would be half a guard.
 *
 * ## Why the TypeScript AST rather than a regex — the same answer as D-062
 *
 * Comments here are full of the very expressions being banned: `shared/money.ts` explains at length
 * why it is *not* `Math.round(parseFloat(x) * 100)`, and `ARCHITECTURE.md`'s reasoning is reproduced
 * in doc comments across the codebase. A text scan flags all of it, and the only ways out are
 * rewording correct documentation or adding suppressions — both of which teach the next person that
 * this guard is a thing to work around. `ts.createSourceFile` has no comments in it by construction.
 *
 * ## A note for whoever writes the third guard
 *
 * `sourceFilesUnder` below is a second copy of the walk in `shared/card-kinds/no-kind-literals.test.ts`.
 * Deliberate at two: each guard stays readable and deletable on its own, and the walk is fifteen
 * lines. At three, extract it — two copies is duplication, three is a pattern nobody owns.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const SCANNED_DIRECTORIES = ['client', 'server', 'shared']
const SCANNED_EXTENSIONS = ['.ts', '.tsx']

/**
 * **Tests are scanned, unlike in D-062, and that is the more important half.**
 *
 * D-062 exempts tests because a test asserting that RESULT moves the balance is legitimately *about*
 * RESULT. No such argument exists here: `SPEC.md` §6 requires every expected value to be written by
 * hand first, so a test that computes one with a float is not describing the rule, it is the exact
 * way a wrong number gets blessed and then defended by a passing assertion.
 *
 * One file is sanctioned, and only one, because it contains the banned expression **on purpose**:
 * `shared/money.test.ts` computes `Math.round(Number.parseFloat(input) * 100)` side by side with the
 * real parser to demonstrate the cent that approach loses at `1.005`. Deleting that comparison to
 * satisfy this guard would delete the evidence for why `parseMoneyToMinor` is written the way it is.
 */
const SANCTIONED = ['shared/money.test.ts']

function sourceFilesUnder(directory: string): string[] {
  const found: string[] = []

  const walk = (absolute: string): void => {
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const child = join(absolute, entry.name)
      if (entry.isDirectory()) {
        walk(child)
        continue
      }
      if (SCANNED_EXTENSIONS.some((extension) => entry.name.endsWith(extension))) {
        found.push(relative(ROOT, child).split(sep).join('/'))
      }
    }
  }

  walk(join(ROOT, directory))
  return found
}

/**
 * An identifier that holds one of the four scaled integers.
 *
 * Underscores are stripped and the name lowercased first, so `profit_minor`, `balanceAfterMinor`
 * and a bare parameter called `minor` are one rule rather than three. The bare form matters most:
 * `formatMinor(minor)` is the signature in `shared/money.ts`, and a suffix pattern that required a
 * prefix would have missed every function that takes money as its only argument.
 */
const MONEYISH = /(?:minor|scaled|bp|hundredths)$/

function isMoneyishName(name: string): boolean {
  return MONEYISH.test(name.toLowerCase().replaceAll('_', ''))
}

/** `profit_minor`, `card.profit_minor`, `minor` — the shapes a scaled integer is referred to by. */
function isMoneyishExpression(node: ts.Node): boolean {
  if (ts.isIdentifier(node)) return isMoneyishName(node.text)
  if (ts.isPropertyAccessExpression(node)) return isMoneyishName(node.name.text)
  return false
}

/**
 * A literal whose *value* is not an integer.
 *
 * By value, not by spelling: `1e3` is written like a float and is exactly 1000, so multiplying a
 * scaled integer by it is safe and flagging it would be noise. `0.01`, `1.5` and `4394.12` are the
 * real thing.
 */
function isFractionalLiteral(node: ts.Node): boolean {
  return ts.isNumericLiteral(node) && !Number.isInteger(Number(node.text))
}

/** Whether a fractional literal appears anywhere in an expression. */
function containsFractionalLiteral(node: ts.Node): boolean {
  if (isFractionalLiteral(node)) return true
  return ts.forEachChild(node, containsFractionalLiteral) ?? false
}

/** Whether a moneyish identifier appears anywhere in an expression. */
function containsMoneyish(node: ts.Node): boolean {
  if (isMoneyishExpression(node)) return true
  return ts.forEachChild(node, containsMoneyish) ?? false
}

/**
 * Which operator a binary expression carries.
 *
 * Read through this rather than by touching `node.operatorToken.kind` directly, because **D-011's
 * lint selectors match `left.property.name === "kind"`** — and `kind` is also the TypeScript
 * compiler's own discriminant on every AST node. So `node.operatorToken.kind === ts.SyntaxKind.SlashToken`
 * trips the card-kind guard, which has nothing to do with it.
 *
 * A real false positive, and the fix is a better name rather than a suppression: this returns a
 * `SyntaxKind` that is called an operator, which is what it is here. Worth knowing before writing the
 * next AST-walking guard — `no-kind-literals.test.ts` never hit it only because it compares nothing,
 * using `ts.isStringLiteral`-style predicates throughout.
 */
function operatorOf(node: ts.BinaryExpression): ts.SyntaxKind {
  const { kind: operator } = node.operatorToken
  return operator
}

/** The guards under which dividing a scaled integer is integer division and not a float. */
const INTEGER_DIVISION_GUARDS = new Set(['trunc', 'floor', 'round', 'ceil'])

function isIntegerDivisionGuard(node: ts.Node | undefined): boolean {
  if (node === undefined || !ts.isCallExpression(node)) return false
  const callee = node.expression
  return ts.isPropertyAccessExpression(callee) && INTEGER_DIVISION_GUARDS.has(callee.name.text)
}

const ARITHMETIC = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.PlusToken,
  ts.SyntaxKind.MinusToken,
  ts.SyntaxKind.AsteriskToken,
  ts.SyntaxKind.SlashToken,
  ts.SyntaxKind.PercentToken,
  ts.SyntaxKind.PlusEqualsToken,
  ts.SyntaxKind.MinusEqualsToken,
  ts.SyntaxKind.AsteriskEqualsToken,
  ts.SyntaxKind.SlashEqualsToken,
])

interface Finding {
  path: string
  rule: string
  code: string
}

/**
 * The four shapes a float gets into money by accident. Each one is a thing someone writes without
 * thinking; see the note at the bottom of this file for the shapes that take deliberate effort and
 * are therefore out of scope.
 */
function findInSource(path: string, source: ts.SourceFile): Finding[] {
  const findings: Finding[] = []
  const at = (node: ts.Node, rule: string): void => {
    findings.push({ path, rule, code: node.getText(source).replaceAll(/\s+/g, ' ').slice(0, 120) })
  }

  /**
   * **A bare fractional literal handed to a scaled integer is allowed in a test, and only there.**
   *
   * `profit_minor: 125.5` inside `client/features/cards/validation.test.ts` is not a defect — it is
   * the test that proves `MinorAmountSchema` *refuses* a fractional amount. Those fixtures are this
   * guard's allies, and flagging them would mean deleting the negative cases that hold the rule at
   * the layer where it is actually enforced.
   *
   * What stays banned in tests is the dangerous half: float *arithmetic*. `SPEC.md` §6 requires every
   * expected value to be written by hand, so `expect(x).toBe(balance_minor * 1.05)` is not a fixture
   * being refused, it is a wrong number computed and then defended by a passing assertion. So a
   * fractional literal reached *through arithmetic* is flagged everywhere, including here.
   */
  const isTest = path.endsWith('.test.ts') || path.endsWith('.test.tsx')

  /** A fractional value flowing into something moneyish, by declaration, assignment or property. */
  const flagFlowInto = (target: ts.Node, value: ts.Node, shape: string): void => {
    if (!containsFractionalLiteral(value)) return
    if (isFractionalLiteral(value) && isTest) return
    at(target, `fractional literal ${shape} a scaled integer`)
  }

  const visit = (node: ts.Node): void => {
    // 1. `parseFloat` at all. There is no legitimate use: money and prices are parsed by reading
    //    the digits out of the string (`parseMoneyToMinor`, `parsePriceToScaled`), because
    //    `1.005 * 100` is `100.49999999999999` and quietly loses a cent.
    if (
      ts.isCallExpression(node) &&
      ((ts.isIdentifier(node.expression) && node.expression.text === 'parseFloat') ||
        (ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'parseFloat'))
    ) {
      at(node, 'parseFloat')
    }

    // 2. `.toFixed()` on anything that came from a scaled integer — `(balance_minor / 100).toFixed(2)`,
    //    which is how money gets onto a screen through a float. CLAUDE.md rule 1 allows `toFixed`
    //    only in "the single display formatter", and `formatMinor` does not need it: it divides and
    //    pads integers instead.
    //
    //    Scoped to a moneyish receiver rather than banned outright, because there is a legitimate
    //    non-money use already in the tree: `megabytes()` in `server/http/images.ts` renders a byte
    //    size to a tenth for an error message, says so in a comment, and the value never re-enters
    //    the system. Rule 1 is about money; a guard that flagged that line would be arguing with
    //    correct code, which is how guards get switched off.
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'toFixed' &&
      containsMoneyish(node.expression)
    ) {
      at(node, 'toFixed on a scaled integer')
    }

    if (ts.isBinaryExpression(node) && ARITHMETIC.has(operatorOf(node))) {
      // 3. Arithmetic between a scaled integer and a fractional literal — `risk_minor * 0.01`, the
      //    percentage done in floats, which is the single most likely defect in today's work.
      const mixesFraction =
        (isMoneyishExpression(node.left) && isFractionalLiteral(node.right)) ||
        (isMoneyishExpression(node.right) && isFractionalLiteral(node.left))
      if (mixesFraction) at(node, 'fractional literal in scaled-integer arithmetic')

      // 4. Dividing a scaled integer, unwrapped — `balance_minor / 100` to get dollars. This is the
      //    one that produces a float out of nothing but integers, and it reads as obviously correct.
      //    Inside Math.trunc/floor/round/ceil it IS integer division, which is the idiom
      //    `shared/money.ts` already uses and the risk calculator uses throughout.
      if (
        operatorOf(node) === ts.SyntaxKind.SlashToken &&
        isMoneyishExpression(node.left) &&
        !isIntegerDivisionGuard(node.parent)
      ) {
        at(node, 'unguarded division of a scaled integer')
      }
    }

    /**
     * 5. A fractional value flowing into a scaled integer, however it gets there.
     *
     * Three shapes, one rule. `containsFractionalLiteral` rather than "is a fractional literal"
     * because the case that actually bites is arithmetic: `const entry_price_scaled = quote * 1.5`
     * has no fractional literal in the target and no moneyish operand, so rules 3 and 4 both miss it
     * while the float lands squarely in a column that must hold an integer.
     */
    if (
      ts.isBinaryExpression(node) &&
      operatorOf(node) === ts.SyntaxKind.EqualsToken &&
      isMoneyishExpression(node.left)
    ) {
      flagFlowInto(node, node.right, 'assigned to')
    }

    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      isMoneyishName(node.name.text) &&
      node.initializer !== undefined
    ) {
      flagFlowInto(node, node.initializer, 'declared as')
    }

    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
      isMoneyishName(node.name.text)
    ) {
      flagFlowInto(node, node.initializer, 'as')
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
    // `true`, unlike D-062: rule 4 has to ask whether a division sits inside `Math.trunc`, and the
    // answer is the parent node. Without it the guard would either flag every integer division in
    // the calculator or let `balance_minor / 100` through, and neither is a usable guard.
    /* setParentNodes */ true,
    path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
}

function findFloats(): Finding[] {
  const findings: Finding[] = []

  for (const directory of SCANNED_DIRECTORIES) {
    for (const path of sourceFilesUnder(directory)) {
      if (SANCTIONED.includes(path)) continue
      findings.push(...findInSource(path, parse(path, readFileSync(join(ROOT, path), 'utf8'))))
    }
  }

  return findings
}

describe('no float arithmetic reaches a scaled integer', () => {
  it('finds none in client/, server/ or shared/', () => {
    const findings = findFloats()

    expect(
      findings.map((finding) => `${finding.path} [${finding.rule}]: ${finding.code}`),
      'Money, prices, rates and volumes are integers end to end (CLAUDE.md rule 1, ' +
        'PHASE2_PLAN_CARD_SPEC.md §3). Parse by reading the digits out of the string, and keep ' +
        'division inside Math.trunc/floor so it stays integer division.',
    ).toEqual([])
  })

  /**
   * A guard that cannot fail is not a guard, and this one is more machinery than D-062 — five rules,
   * a parent lookup and a name normaliser. Each rule is proven to fire on the shape it is for,
   * because any of them could be quietly inert in a way that passes forever.
   */
  it.each([
    { rule: 'parseFloat', code: 'const profit_minor = Math.round(Number.parseFloat(typed) * 100)' },
    { rule: 'parseFloat', code: 'const x = parseFloat(typed)' },
    { rule: 'toFixed', code: 'export const show = (minor: number) => minor.toFixed(2)' },
    { rule: 'fractional', code: 'const fee_minor = balance_minor * 0.01' },
    { rule: 'fractional', code: 'const risk_minor = 0.01 * balanceMinor' },
    { rule: 'fractional', code: 'const entry_price_scaled = quote * 1.5' },
    { rule: 'unguarded division', code: 'const dollars = balance_minor / 100' },
    { rule: 'unguarded division', code: 'const units = card.entry_price_scaled / priceScale' },
    { rule: 'declared', code: 'const total_minor = 12.5' },
    { rule: 'property', code: 'const row = { profit_minor: 12.5, loss_minor: 0 }' },
    { rule: 'assigned', code: 'let total_minor = 0; total_minor = 12.5' },
    { rule: 'bp suffix', code: 'const rr_bp = ratio * 1.5' },
    { rule: 'hundredths suffix', code: 'const volume_lots_hundredths = lots * 0.5' },
  ])('detects $rule in: $code', ({ code }) => {
    expect(findInSource('sample.ts', parse('sample.ts', code))).not.toEqual([])
  })

  /**
   * And the other direction, which matters just as much: a guard that flags correct code gets
   * disabled within the week. Every line here is real or about to be — the integer-division idiom
   * `shared/money.ts` uses, and the shapes `shared/risk.ts` is built out of.
   */
  it.each([
    { why: 'integer division under Math.trunc', code: 'const whole = Math.trunc(absolute_minor / 100)' },
    { why: 'integer division under Math.floor', code: 'const v = Math.floor(budget_minor / step)' },
    { why: 'remainder is integer-safe', code: 'const fraction = absolute_minor % 100' },
    { why: 'integer multiplication', code: 'const risk_minor = distance_scaled * volume_hundredths' },
    { why: 'adding integers', code: 'balance_minor += profit_minor - loss_minor' },
    { why: 'an exponent that is a whole number', code: 'const big_minor = units_minor * 1e3' },
    { why: 'a float that has nothing to do with money', code: 'const ratio = contrast / 4.5' },
    { why: 'a float in a comment', code: '/** Not Math.round(parseFloat(x) * 100) — see D-022. */\nexport const x = 1' },
    { why: 'a float inside a string', code: 'const hint = "e.g. 125.50, never parseFloat"' },
  ])('leaves $why alone: $code', ({ code }) => {
    expect(findInSource('sample.ts', parse('sample.ts', code))).toEqual([])
  })

  /** The scan must actually be reading files — an empty sweep would pass silently (D-076's rule). */
  it('scans a meaningful number of files', () => {
    const scanned = SCANNED_DIRECTORIES.flatMap(sourceFilesUnder).filter(
      (path) => !SANCTIONED.includes(path),
    )

    expect(scanned.length).toBeGreaterThan(80)
  })

  /**
   * ## What this deliberately does NOT catch
   *
   * Named, in D-062's spirit, because a guard whose docstring claims more than it delivers is worse
   * than a narrow one honestly described:
   *
   * - **A float arriving through a variable** — `const rate = 0.01; risk_minor * rate`. Catching it
   *   needs constant propagation, which is a type-checker's job rather than a test's.
   * - **A name that does not carry a suffix** — `const lots = budget / distance`. Inherent to a
   *   suffix-based guard, and the reason the naming rule in CLAUDE.md rule 1 is a rule: the suffix
   *   is what makes the value checkable, which is most of why it is required.
   * - **`Number('1.5')`** — indistinguishable at the AST from `Number(digits)`, which is how both
   *   `parseMoneyToMinor` and `parsePriceToScaled` legitimately convert the digit groups they have
   *   already matched.
   * - **Arithmetic inside the calculator that is wrong but integral.** Out of scope on purpose: an
   *   integer formula can still be the wrong formula, and what holds `shared/risk.ts` correct is its
   *   hand-computed test table (SPEC.md §6), not this scan. This guard answers "is it an integer",
   *   never "is it the right integer".
   *
   * Each of those takes deliberate effort to write. The defect this guard is for — `balance_minor / 100`
   * to put dollars on a screen — is the one someone writes without thinking.
   */
  it('is honest about its limits', () => {
    // The documented gap, asserted so that closing it later is a visible change to this file rather
    // than a silent widening nobody reviews.
    const viaVariable = 'const rate = 0.01\nconst fee_minor = balance_minor * rate'
    expect(findInSource('sample.ts', parse('sample.ts', viaVariable))).toEqual([])
  })
})
