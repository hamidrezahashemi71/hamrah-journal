import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { filesUnder, ROOT } from '../../shared/source-files.ts'
import { isLintAllowlisted } from './token-sheet.ts'

/**
 * **Every stylesheet is written in logical properties** — `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §5, the
 * guard that spec calls the most important mechanical rule of the phase.
 *
 * Direction is set once, on `<html dir>`, and everything below it has to follow. `padding-left` does not:
 * it stays on the left in a Farsi layout, and nothing fails — the screen is simply wrong in one corner,
 * and nobody sees it until the corner is the one he uses. Converting the files once is minutes; keeping
 * them converted after the next feature is the whole job, and a rule nothing enforces is a comment.
 *
 * ## Read as declarations, not as text
 *
 * Comments are removed first. `Toolbar.module.css` explains in prose why it uses `margin-inline-start`
 * *rather than `margin-left`*, and a guard that flagged that sentence would be arguing with the one file
 * that already did it right — D-062's reason for walking an AST, one language over.
 *
 * ## Every `.css` under `client/`, `tokens.css` included
 *
 * The spec names `.module.css`. The base stylesheet is scanned too: it has no physical property today,
 * and the day it grows one it is styling every screen at once.
 */

interface Finding {
  readonly path: string
  readonly rule: string
  readonly declaration: string
}

interface Declaration {
  readonly property: string
  readonly value: string
}

/** Comments out, each replaced by spaces so nothing after it moves. */
function withoutComments(css: string): string {
  return css.replaceAll(/\/\*[\s\S]*?\*\//g, (comment) => comment.replaceAll(/\S/g, ' '))
}

/**
 * Every `property: value` in the sheet.
 *
 * Split on braces: a stretch that ends at `}` is a block's body, and one that ends at `{` is a selector
 * or an at-rule prelude — `.item:hover`, `@media (hover: none)` — whose colons are not declarations.
 */
function declarationsOf(css: string): Declaration[] {
  const parts = withoutComments(css).split(/([{}])/)
  const found: Declaration[] = []

  for (let index = 0; index < parts.length; index += 2) {
    const segment = parts[index] ?? ''
    const pieces = segment.split(';')
    // Before a `{`, the last piece is the selector; everything before it (CSS nesting) is still a body.
    if (parts[index + 1] === '{') pieces.pop()

    for (const piece of pieces) {
      const colon = piece.indexOf(':')
      if (colon === -1) continue
      const property = piece.slice(0, colon).trim().toLowerCase()
      if (!/^-?[a-z][a-z-]*$/.test(property)) continue
      found.push({ property, value: piece.slice(colon + 1).trim() })
    }
  }

  return found
}

/** A property whose name carries the side: `padding-left`, `border-top-right-radius`, bare `left`. */
const PHYSICAL_NAME = /(?:^|-)(?:left|right)(?:-|$)/

/** The value with quoted strings, `url()` and `var()` names taken out, so only real keywords remain. */
function keywordsOf(value: string): string {
  return value
    .replaceAll(/(["'])(?:\\.|(?!\1).)*\1/g, ' ')
    .replaceAll(/url\([^)]*\)/g, ' ')
    .replaceAll(/var\(\s*--[\w-]+/g, ' ')
}

/** Space-separated values at the top level, so `calc(1px + 2px)` is one value, not three. */
function valuesOf(value: string): string[] {
  const values: string[] = []
  let depth = 0
  let current = ''
  for (const character of value.replace(/!important$/, '').trim()) {
    if (character === '(') depth += 1
    if (character === ')') depth -= 1
    if (/\s/.test(character) && depth === 0) {
      if (current !== '') values.push(current)
      current = ''
      continue
    }
    current += character
  }
  if (current !== '') values.push(current)
  return values
}

/** The shorthands whose four-value form is top, right, bottom, left. */
const BOX_SHORTHANDS = new Set([
  'padding',
  'margin',
  'inset',
  'border-width',
  'border-style',
  'border-color',
  'scroll-padding',
  'scroll-margin',
])

/** Right and left differ in a four-value box shorthand, so the layout does not mirror. */
function isAsymmetricBox(value: string): boolean {
  const values = valuesOf(value)
  return values.length === 4 && values[1] !== values[3]
}

/**
 * The corners are not their own mirror image.
 *
 * `border-radius` lists top-left, top-right, bottom-right, bottom-left, with missing values repeated from
 * the opposite corner; mirroring swaps left for right, so the shape survives only when each pair along
 * the top and along the bottom is equal. Both halves of an elliptical `a / b` are checked.
 */
function isAsymmetricRadius(value: string): boolean {
  return value.split('/').some((half) => {
    const [a, b, c, d] = valuesOf(half)
    if (b === undefined) return false
    if (c === undefined) return a !== b
    if (d === undefined) return a !== b || c !== b
    return a !== b || c !== d
  })
}

export function findPhysical(path: string, css: string): Finding[] {
  const findings: Finding[] = []

  for (const { property, value } of declarationsOf(css)) {
    // A custom property is a name, not a side of anything; what uses it is checked where it is used.
    if (property.startsWith('--')) continue
    const at = (rule: string): void => {
      findings.push({ path, rule, declaration: `${property}: ${value}` })
    }

    if (PHYSICAL_NAME.test(property)) at('a physical property — use its inline-start / inline-end form')
    else if (/\b(?:left|right)\b/.test(keywordsOf(value))) at('a physical keyword — use start / end')
    else if (BOX_SHORTHANDS.has(property) && isAsymmetricBox(value)) at('a shorthand whose right and left differ')
    else if (property === 'border-radius' && isAsymmetricRadius(value)) at('corners that do not mirror')
  }

  return findings
}

describe('every stylesheet is written in logical properties', () => {
  // Chart internals are LTR in both locales by rule, so their `left` is a real left (DS-1, D-817) — the shared list.
  const sheets = filesUnder('client', ['.css']).filter((path) => !isLintAllowlisted(path))

  it('steps aside for a chart, and for nothing beside it', () => {
    expect(isLintAllowlisted('client/features/stats/charts/Equity.module.css')).toBe(true)
    expect(isLintAllowlisted('client/features/stats/Stats.module.css')).toBe(false)
    expect(isLintAllowlisted('client/features/chartsish/Box.module.css')).toBe(false)
  })

  it('finds no physical direction in client/', () => {
    const findings = sheets.flatMap((path) => findPhysical(path, readFileSync(join(ROOT, path), 'utf8')))

    expect(
      findings.map((finding) => `${finding.path} [${finding.rule}]: ${finding.declaration}`),
      'Direction is set once, on <html dir> (PHASE3 spec §5). padding-left stays on the left in Farsi; ' +
        'write padding-inline-start, inset-inline-end, text-align: start.',
    ).toEqual([])
  })

  /** §7: a sweep that read nothing would pass everything. */
  it('scans every stylesheet, tokens included', () => {
    expect(sheets.length).toBeGreaterThanOrEqual(30)
    expect(sheets).toContain('client/design/tokens.css')
  })

  /** A guard that cannot fail is not a guard: each rule, on the shape it exists for. */
  it.each([
    '.a { padding-left: 1rem; }',
    '.a { margin-right: 0 }',
    '.a { border-left: 2px solid var(--border); }',
    '.a { border-right-color: red; }',
    '.a { border-top-left-radius: 2px; }',
    '.a { scroll-margin-left: 1rem; }',
    '.a { position: absolute; left: 0; }',
    '.a { right: 0; }',
    '.a { text-align: left; }',
    '.a { float: right; }',
    '.a { clear: left; }',
    '.a { justify-content: left; }',
    '.a { background-position: right top; }',
    '.a { transform-origin: left center; }',
    '.a { padding: 0 1rem 0 2rem; }',
    '.a { margin: 0 auto 0 var(--space-2); }',
    '.a { inset: 0 auto 0 0; }',
    '.a { border-width: 0 0 0 2px; }',
    '.a { border-radius: 4px 0 0 4px; }',
    '.a { border-radius: 4px 0; }',
    '.a { border-radius: 4px 4px 2px; }',
    '@media (hover: none) { .a { padding-right: 1px; } }',
    '.a { color: red; padding-left: 1px }',
    '.a:hover:not(:disabled) { margin-left: 1px; }',
  ])('detects %s', (css) => {
    expect(findPhysical('sample.css', css)).not.toEqual([])
  })

  /** And the other way: a guard that argues with correct CSS gets switched off within the week. */
  it.each([
    '.a { padding-inline-start: 1rem; margin-inline-end: 0; }',
    '.a { border-inline-start: 2px solid var(--border); }',
    '.a { inset-inline-end: 0; inset-block: 0; }',
    '.a { inset: auto 0 0 0; }',
    '.a { padding: var(--space-2) var(--space-3); }',
    '.a { margin: 0 auto; }',
    '.a { padding: 1px 2px 3px 2px; }',
    '.a { padding: calc(1px + 2px) 0 calc(4px + 2px) 0; }',
    '.a { border-radius: var(--radius); }',
    '.a { border-radius: 4px 4px 0 0; }',
    '.a { text-align: start; }',
    '.a { box-shadow: inset 0 -2px 0 var(--ink-350); }',
    '.a { border-bottom: 1px solid var(--border); }',
    ".a { font-feature-settings: 'tnum' 1; }",
    '.a { content: "left"; }',
    '/* margin-left rather than margin-inline-start would be wrong here */ .a { color: red; }',
    '.item:hover .controls, .item:focus-within .controls { opacity: 1; }',
    '@media (hover: none) { .controls { opacity: 1; } }',
    '.a { --space-left: 1px; }',
  ])('leaves alone %s', (css) => {
    expect(findPhysical('sample.css', css)).toEqual([])
  })

  /**
   * ## What this deliberately does not catch
   *
   * - **`translateX()` and `box-shadow` x-offsets.** A sign is direction there, but so is centring, and
   *   telling them apart needs to know what the element is for.
   * - **Direction outside CSS**: a `style={{ marginLeft }}` in a component (none today), the `←`/`→` glyphs
   *   in the image strip, and the arrow keys of the viewer (spec §6). Those are 12c's RTL pass.
   * - **A custom property holding a physical shorthand** — `--pad: 0 1rem 0 2rem` used as `padding:
   *   var(--pad)`. Checking it means resolving variables; nothing in `tokens.css` is shaped like that.
   *
   * Asserted, so closing a gap later is a visible change to this file rather than a silent widening.
   */
  it('is honest about its limits', () => {
    expect(findPhysical('sample.css', '.a { transform: translateX(4px); box-shadow: 2px 0 0 red; }')).toEqual([])
  })
})
