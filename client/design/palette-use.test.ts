import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { filesUnder, ROOT } from '../../shared/source-files.ts'
import { rawPaletteNames, readTokenSheet, withoutComments } from './token-sheet.ts'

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
