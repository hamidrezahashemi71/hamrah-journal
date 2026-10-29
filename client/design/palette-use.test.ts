import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { filesUnder, ROOT } from '../../shared/source-files.ts'
import { isLintAllowlisted, rawPaletteNames, readTokenSheet, withoutComments } from './token-sheet.ts'

/**
 * **A component never names a raw colour** — `tokens.css`'s own rule ("Components use ONLY the semantic
 * names, so a palette change is one edit here rather than a search across the app"), enforced from 13b.
 *
 * Until today that rule was a comment, and five stylesheets were already past it: `Button.module.css`
 * (`--ink-100`, `--ink-900`, `--ink-600` and a literal `#fffaf2`), `ImageStrip`, `CardImages` and
 * `Lightbox` (`--ink-850`, `--ink-900`) and `DayTabs` (`--ink-350`).
 *
 * **A second theme is what makes it more than tidiness.** `--ink-850` is a dark-palette value by
 * definition; a light theme cannot reach into it, so those five places would have stayed dark on a light
 * page — a screenshot's backdrop, the primary button, today's rule — and no contrast test would have
 * noticed, because the tokens they check would all be correct. The token system either supports a second
 * theme or it was never a token system, and this is the part of that sentence a test can hold.
 *
 * The raw ramp is **derived from `tokens.css`** rather than listed here, so a light ramp added under a new
 * name is guarded on the day it lands. The card-kind accents are deliberately not raw: the registry names
 * them and components are meant to use them (ARCHITECTURE.md §3).
 */

const CSS = readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8')
const RAW = rawPaletteNames(readTokenSheet(CSS), CARD_KIND_LIST.map((kind) => `--${kind.accent}`))

/** A colour written into a component: `#rrggbb`, `#rgb`, `#rrggbbaa`. */
const HEX_LITERAL = /#[0-9a-fA-F]{3,8}\b/g

interface Finding {
  readonly path: string
  readonly what: string
}

function findingsIn(path: string): Finding[] {
  const css = withoutComments(readFileSync(join(ROOT, path), 'utf8'))
  const findings: Finding[] = []

  for (const match of css.matchAll(/var\(\s*(--[\w-]+)/g)) {
    const name = match[1] ?? ''
    if (RAW.has(name)) findings.push({ path, what: `var(${name})` })
  }
  for (const match of css.matchAll(HEX_LITERAL)) {
    findings.push({ path, what: match[0] })
  }

  return findings
}

describe('components style themselves from semantic tokens only', () => {
  const sheets = filesUnder('client', ['.module.css'])

  it('there are stylesheets to scan, so an empty walk cannot pass for a clean one', () => {
    expect(sheets.length).toBeGreaterThan(10)
  })

  it('no component stylesheet names a raw palette token or writes a colour of its own', () => {
    const findings = sheets.flatMap((path) => findingsIn(path))
    expect(
      findings.map((finding) => `${finding.path}: ${finding.what}`),
      'these cannot follow a theme — give the colour a semantic name in tokens.css and use that',
    ).toEqual([])
  })

  it('knows what the raw ramp is, so the scan above is not matching nothing', () => {
    expect(RAW.has('--ink-900')).toBe(true)
    expect(RAW.has('--kind-plan'), 'a card-kind accent is semantic, not raw').toBe(false)
  })
})

/**
 * **No colour is written anywhere but `tokens.css`** (DS-1 item 2, D-817) — the scan above, widened: every `.css` under
 * `client/` (not only modules), and every way of writing a colour, not only `#hex`. `rgb(10 9 7 / 70%)` behind a modal
 * was the case it was written for: a literal no theme can reach, and invisible to a hex-only matcher.
 *
 * Keywords that name no colour of their own — `transparent`, `currentColor`, `inherit` — are not findings. The
 * allowlist (`CSS_LINT_ALLOWLIST`: chart internals, fonts) is shared with the logical-properties lint.
 */
const COLOUR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi
const NAMED_COLOUR =
  /(?<![\w-])(?:white|black|red|green|blue|yellow|orange|purple|pink|brown|gr[ae]y|silver|gold|navy|teal|olive|maroon|lime|aqua|cyan|magenta|fuchsia)(?![\w-])/gi

/** Every colour written in a stylesheet's declarations: hex, a colour function, or a named colour. */
export function rawColoursIn(css: string): string[] {
  // Declarations only: a value is what follows a `:` up to `;` or `}` — selectors (`.gold`) and custom-property names stay out.
  const values = [...withoutComments(css).matchAll(/:\s*([^;{}]+)[;}]/g)].map((match) =>
    (match[1] ?? '').replaceAll(/var\(\s*--[\w-]+/g, ' ').replaceAll(/(["'])(?:\\.|(?!\1).)*\1/g, ' '),
  )
  return values.flatMap((value) => [
    ...[...value.matchAll(HEX_LITERAL)].map((match) => match[0]),
    ...[...value.matchAll(COLOUR_FUNCTION)].map((match) => match[0]),
    ...[...value.matchAll(NAMED_COLOUR)].map((match) => match[0]),
  ])
}

describe('no client stylesheet writes a colour of its own', () => {
  const sheets = filesUnder('client', ['.css']).filter((path) => path !== 'client/design/tokens.css' && !isLintAllowlisted(path))

  it('finds no raw colour outside tokens.css', () => {
    const findings = sheets.flatMap((path) => rawColoursIn(readFileSync(join(ROOT, path), 'utf8')).map((what) => `${path}: ${what}`))
    expect(findings, 'name the colour in tokens.css (both themes) and use var(--its-name)').toEqual([])
  })

  /** A guard that cannot fail is not a guard: each way of writing a colour, on its own. */
  it.each([
    '.a { color: #fff; }',
    '.a { background: rgb(10 9 7 / 70%); }',
    '.a { background: rgba(0, 0, 0, 0.5); }',
    '.a { color: hsl(20 10% 50%); }',
    '.a { color: oklch(70% 0.1 160); }',
    '.a { border: 1px solid black; }',
    '.a { outline-color: Grey }',
    '.a { box-shadow: 0 0 0 2px white, inset 0 1px red; }',
    '@media (hover: none) { .a { color: gold; } }',
  ])('detects %s', (css) => {
    expect(rawColoursIn(css)).not.toEqual([])
  })

  it.each([
    '.a { color: var(--text-primary); }',
    '.a { background: color-mix(in srgb, var(--loss) 14%, transparent); }',
    '.a { border: 1.5px solid currentColor; }',
    '.a { color: inherit; background: transparent; }',
    '.a { white-space: nowrap; }',
    '.gold, .red-line { color: var(--star); }',
    '.a { font-feature-settings: "tnum" 1; content: "red"; }',
    '.a { grid-template-areas: "lead trailing"; }',
    '/* rgb(1 2 3) in prose */ .a { color: var(--loss); }',
    '.a { --name-white: 1px; }',
  ])('leaves alone %s', (css) => {
    expect(rawColoursIn(css)).toEqual([])
  })

  it('steps aside for chart internals and fonts only', () => {
    expect(isLintAllowlisted('client/features/stats/charts/Equity.module.css')).toBe(true)
    expect(isLintAllowlisted('client/design/fonts/x.css')).toBe(true)
    expect(isLintAllowlisted('client/features/stats/Stats.module.css')).toBe(false)
  })
})
