import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { contrastRatio, paletteOf, readTokenSheet, resolveColour, type ThemeName } from './token-sheet.ts'

/**
 * **Every ink on every ground, both themes, at WCAG AA's 4.5:1** (DS-1 item 3, D-817) — computed from `tokens.css`,
 * the matrix `tokens.test.ts` samples. Two lists, the pairs generated from them, never written by hand.
 *
 * - **INK**: every token text is drawn in. `--text-disabled` is not one — WCAG exempts an inactive control, and looking
 *   unavailable is its job. `--on-accent-fill` is not either: it is only ever on `--accent-fill` (`tokens.test.ts`).
 * - **GROUND**: every surface text sits on, the two hover steps included — a row's text is still read while pointed at.
 *
 * **`KNOWN_SHORTFALLS` is what the matrix found on its first run** (2026-10-29): eleven pairs under 4.5:1, each a
 * decision row for the owner in `UI_DESIGN_SYSTEM.md` §8 — fixing one is a colour change, which DS-1 does not make
 * (owner's ruling). The list is exact and only shrinks: a new failure is red, and a listed pair that now passes is red
 * too, so the fix removes its line in the same diff.
 */

const sheet = readTokenSheet(fs.readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8'))

const INK = [
  '--text-primary',
  '--text-secondary',
  '--text-faint',
  '--profit',
  '--loss',
  '--compliance-within',
  '--news',
  '--mood-heated',
  '--mood-low',
  '--caution',
  '--practice',
  ...CARD_KIND_LIST.map((kind) => `--${kind.accent}`),
] as const

const GROUND = ['--bg-page', '--bg-rail', '--bg-surface', '--bg-raised', '--bg-hover', '--bg-raised-hover'] as const

/** `theme ink ground` → the ratio measured on 2026-10-29, for the record. */
const KNOWN_SHORTFALLS: Readonly<Record<string, number>> = {
  'dark --text-secondary --bg-raised-hover': 4.03,
  'dark --mood-low --bg-raised-hover': 4.03,
  'dark --text-faint --bg-raised': 3.98,
  'dark --text-faint --bg-hover': 3.98,
  'dark --text-faint --bg-raised-hover': 3.26,
  'dark --loss --bg-raised-hover': 4.33,
  'dark --practice --bg-raised-hover': 4.38,
  'light --text-faint --bg-hover': 4.34,
  'light --profit --bg-hover': 4.29,
  'light --profit --bg-raised-hover': 4.45,
  'light --loss --bg-hover': 4.45,
}

const THEMES: readonly ThemeName[] = ['dark', 'light']

const pairs = THEMES.flatMap((theme) => {
  const palette = paletteOf(sheet, theme)
  return INK.flatMap((ink) =>
    GROUND.map((ground) => {
      const inkHex = resolveColour(palette, ink)
      const groundHex = resolveColour(palette, ground)
      const ratio = inkHex === null || groundHex === null ? 0 : contrastRatio(inkHex, groundHex)
      return { key: `${theme} ${ink} ${ground}`, ratio, resolved: inkHex !== null && groundHex !== null }
    }),
  )
})

describe('every ink on every ground', () => {
  it('generates the whole matrix, and every token in it resolves to a colour', () => {
    expect(pairs).toHaveLength(THEMES.length * INK.length * GROUND.length)
    expect(pairs.filter((pair) => !pair.resolved).map((pair) => pair.key)).toEqual([])
  })

  it('clears 4.5:1, except exactly the pairs §8 hands to the owner', () => {
    const failing = Object.fromEntries(pairs.filter((pair) => pair.ratio < 4.5).map((pair) => [pair.key, Math.round(pair.ratio * 100) / 100]))
    expect(failing, 'a new pair under 4.5:1 is a defect; a listed pair that now passes is removed from KNOWN_SHORTFALLS').toEqual(KNOWN_SHORTFALLS)
  })
})
