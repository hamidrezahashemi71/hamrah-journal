import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from './source-files.ts'

/**
 * **Latin digits, always, in both languages** — `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §2.
 *
 * Every price, volume, amount, percentage, R:R, time and day number renders as `0123456789` with `.` as
 * the decimal separator, in Farsi as in English. He reads these figures against MetaTrader and
 * TradingView, which print Latin digits; a journal showing Extended Arabic-Indic digits beside a terminal
 * showing `4400.00` is a misread trade waiting to happen.
 *
 * And the formatting is already exact by construction — `shared/money.ts`, `shared/price.ts` and
 * `risk/format.ts` build strings from integers. Routing any of it through a locale formatter brings back
 * what D-041 banned for clock times: a number whose appearance depends on the machine it is read on.
 *
 * ## Two rules
 *
 * 1. **No locale formatter**: `Intl.NumberFormat`, `Intl.DateTimeFormat`, `.toLocaleString`,
 *    `.toLocaleDateString`, `.toLocaleTimeString`. Tests are scanned too — an expected value produced by
 *    a locale formatter is D-080's float-computed expectation in another costume.
 * 2. **No Arabic-Indic (U+0660–0669) or Extended Arabic-Indic (U+06F0–06F9) digit** in a string,
 *    template, regular expression or JSX text. Read from the *cooked* value, so `'۴'` written as an
 *    escape is caught like the character itself. Tests are **exempt** from this rule, and must be:
 *    `shared/money.test.ts` feeds such digits to the parser to prove it refuses them — a fixture on the
 *    guard's side, as D-080's fractional-literal exemption argues.
 *
 * `client/` and `shared/` — the display formatters the client renders live in `shared/`. Not `server/`,
 * which renders nothing he reads, and not `e2e/`, where Farsi prose with its own digits is typed on purpose.
 *
 * The TypeScript AST rather than a regex, for D-062's reason: this file's own prose quotes the forbidden
 * digits, and comments are not in the tree.
 */

const SCANNED = ['client', 'shared'] as const

/** The Unicode ranges, written as escapes so this file never contains the characters it forbids. */
const NON_LATIN_DIGIT = /[٠-٩۰-۹]/

/**
 * **The one file allowed to call `Intl.DateTimeFormat`** (FIELD-3, D-635): it reads an exchange's wall clock as
 * integers — Latin digits asked for, every part through `Number()` — and renders nothing. A second entry fails
 * the test below; a new need is argued here, by name, with its reason.
 */
export const SANCTIONED_INTL: Readonly<Record<string, string>> = {
  'shared/sessions/zone-clock.ts': 'reads integers back from formatToParts for the session hours; never renders',
}

const LOCALE_METHODS = new Set(['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'])
const LOCALE_FORMATTERS = new Set(['NumberFormat', 'DateTimeFormat'])

interface Finding {
  readonly path: string
  readonly rule: string
  readonly code: string
}

/** `Intl`, or `globalThis.Intl` / `window.Intl`. */
function isIntl(node: ts.Expression): boolean {
  if (ts.isIdentifier(node)) return node.text === 'Intl'
  return ts.isPropertyAccessExpression(node) && node.name.text === 'Intl'
}

/** The text a literal really holds, escapes resolved — or null for a node that is not one. */
function literalTextOf(node: ts.Node): string | null {
  if (
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddle(node) ||
    ts.isTemplateTail(node) ||
    ts.isRegularExpressionLiteral(node) ||
    ts.isJsxText(node)
  ) {
    return node.text
  }
  return null
}

export function findLocaleDigits(path: string, source: ts.SourceFile): Finding[] {
  const findings: Finding[] = []
  const isTest = /\.test\.tsx?$/.test(path)
  const at = (node: ts.Node, rule: string): void => {
    findings.push({ path, rule, code: node.getText(source).replaceAll(/\s+/g, ' ').slice(0, 120) })
  }

  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node)) {
      if (LOCALE_METHODS.has(node.name.text)) at(node, `${node.name.text} renders digits by locale`)
      if (LOCALE_FORMATTERS.has(node.name.text) && isIntl(node.expression) && !(path in SANCTIONED_INTL)) {
        at(node, `Intl.${node.name.text} renders digits by locale`)
      }
    }

    const text = literalTextOf(node)
    if (text !== null && !isTest && NON_LATIN_DIGIT.test(text)) at(node, 'a non-Latin digit')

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

const SCANNED_FILES = SCANNED.flatMap((directory) => sourceFilesUnder(directory))

describe('every digit on screen is a Latin digit', () => {
  it('finds no locale formatter and no non-Latin digit in client/ or shared/', () => {
    const findings = SCANNED_FILES.flatMap((path) =>
      findLocaleDigits(path, parse(path, readFileSync(join(ROOT, path), 'utf8'))),
    )

    expect(
      findings.map((finding) => `${finding.path} [${finding.rule}]: ${finding.code}`),
      'Latin digits in both languages (PHASE3 spec §2). Build the string from the integer, as ' +
        'formatMinor and formatScaled do — never through a locale.',
    ).toEqual([])
    // A parse of every file in the tree: ~1 s alone, past 5 s beside the suite's other workers (EXEC-1, D-711) — the
    // allowance `no-float-money.test.ts` already gives its own whole-tree scan. The assertion is unchanged.
  }, 60_000)

  it('sanctions exactly one Intl reader, and only for the DateTimeFormat it reads', () => {
    expect(Object.keys(SANCTIONED_INTL)).toEqual(['shared/sessions/zone-clock.ts'])
    const reader = "const r = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/London' })"
    expect(findLocaleDigits('shared/sessions/zone-clock.ts', parse('shared/sessions/zone-clock.ts', reader))).toEqual([])
    expect(findLocaleDigits('shared/sessions/other.ts', parse('shared/sessions/other.ts', reader))).not.toEqual([])
    const formatted = "const s = (0.5).toLocaleString('fa')"
    expect(findLocaleDigits('shared/sessions/zone-clock.ts', parse('shared/sessions/zone-clock.ts', formatted))).not.toEqual([])
  })

  /** §7: an empty sweep passes everything. */
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('scans a meaningful number of files', () => {
    expect(SCANNED_FILES.length).toBeGreaterThan(100)
  }, 60_000)

  it.each([
    { path: 'a.ts', code: "export const show = (n: number) => n.toLocaleString('fa-IR')" },
    { path: 'a.ts', code: "export const show = (n: number) => n.toLocaleString('en-US', { useGrouping: true })" },
    { path: 'a.ts', code: 'const day = new Date().toLocaleDateString()' },
    { path: 'a.ts', code: "const clock = when.toLocaleTimeString('en-GB')" },
    { path: 'a.ts', code: "const format = new Intl.NumberFormat('fa')" },
    { path: 'a.ts', code: "const format = Intl.DateTimeFormat('fa-IR-u-ca-persian')" },
    { path: 'a.ts', code: 'const format = globalThis.Intl.NumberFormat' },
    { path: 'a.test.ts', code: "expect(formatMinor(1)).toBe((0.01).toLocaleString('en-US'))" },
    { path: 'a.ts', code: 'const price = "۴۴۰۰.۰۰"' },
    { path: 'a.ts', code: "const count = '٤٤'" },
    { path: 'a.ts', code: 'const label = `${String(n)} ۲ cards`' },
    { path: 'a.ts', code: 'const pattern = /[۰-۹]/' },
    { path: 'a.tsx', code: 'export const cell = <span>۴۴۰۰</span>' },
    { path: 'a.ts', code: 'const escaped = "\\u06F4"' },
  ])('detects $code in $path', ({ path, code }) => {
    expect(findLocaleDigits(path, parse(path, code))).not.toEqual([])
  })

  it.each([
    { path: 'a.ts', code: 'const text = String(4400) + (12).toString()' },
    { path: 'a.ts', code: "const upper = 'xauusd'.toLocaleUpperCase()" },
    { path: 'a.ts', code: "const plural = new Intl.PluralRules('en')" },
    { path: 'a.ts', code: 'const note = "زیر دو آر، ولی می‌گیرم"' },
    { path: 'a.ts', code: '/* ۴۴۰۰.۰۰ is what this refuses */ export const x = 1' },
    { path: 'a.test.ts', code: "expect(() => parseMoneyToMinor('٣٤')).toThrow()" },
    { path: 'a.ts', code: 'const LOCALE = "toLocaleString"' },
  ])('leaves alone $code in $path', ({ path, code }) => {
    expect(findLocaleDigits(path, parse(path, code))).toEqual([])
  })

  /**
   * ## What this deliberately does not catch
   *
   * - **A formatter reached without its name** — `const { NumberFormat } = Intl`, or `Intl['NumberFormat']`.
   *   Each takes deliberate effort; the defect this is for is the one written without thinking.
   * - **Digits arriving as data**: a Farsi note he typed with Persian digits is his text and is shown as
   *   typed. The rule is about what the app renders, not about rewriting what he wrote.
   * - **Locale files that are not TypeScript.** If 12b writes the strings as JSON, this scan must grow
   *   to read them, or a Persian digit in a translated sentence walks straight past it.
   * - **A future input normaliser** that maps Persian digits typed on a Farsi keyboard to Latin would need
   *   those characters in a pattern. It would be sanctioned here by name, with its reason.
   */
  it('is honest about its limits', () => {
    expect(findLocaleDigits('a.ts', parse('a.ts', 'const { NumberFormat } = Intl'))).toEqual([])
  })
})
