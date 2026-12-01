import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { THEMES as THEMES_LIST } from '../../shared/theme.ts'
import { contrastRatio, paletteOf, readTokenSheet, resolveColour, resolveTint, type ThemeName } from './token-sheet.ts'

/**
 * **Every ink on every ground, every theme, at WCAG AA's 4.5:1** (DS-1 item 3, D-817; «طلوع» since THEME-1, D-1021) —
 * computed from `tokens.css`,
 * the matrix `tokens.test.ts` samples. Two lists, the pairs generated from them, never written by hand.
 *
 * - **INK**: every token text is drawn in. `--text-disabled` is not one — WCAG exempts an inactive control, and looking
 *   unavailable is its job. `--on-accent-fill` is not either: it is only ever on `--accent-fill` (`tokens.test.ts`).
 * - **GROUND**: every surface text sits on, the two hover steps included — a row's text is still read while pointed at.
 *
 * **Zero shortfalls since DS-2** (D-824). The matrix's first run (2026-10-29) found eleven pairs under 4.5:1; DS-2 cleared
 * ten with the smallest lightness moves, both themes. **The eleventh is the one exception, by the owner's ruling
 * (2026-10-30)**: dark `--text-faint` on `--bg-raised-hover` reaches 4.5:1 only if faint becomes secondary (1.00 between
 * them), and darkening that ground makes it `--bg-raised` (1.004 — the hover gone). Nothing draws faint there — the
 * ground is a secondary button's and the toast ×'s hover, and both turn primary — so it is held at the 3:1 floor instead.
 * `HOVER_AT_3` is exact like the old list: a pair that now clears 4.5 is red until its line goes.
 */

const sheet = readTokenSheet(fs.readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8'))

const INK = [
  '--text-primary',
  '--text-secondary',
  '--text-faint',
  '--profit',
  '--loss',
  '--danger', // THEME-1: what says no — the loss colour in dark and light, the chart's red in «طلوع» (D-1022)
  '--compliance-within',
  '--news',
  '--mood-heated',
  '--mood-low',
  '--caution',
  '--practice',
  '--text-mark-amber', // READ-1: his three mark tones
  '--text-mark-olive',
  '--text-mark-rust',
  '--price-entry', // UX-12 item 10: a plan's three prices (D-1109)
  '--price-stop',
  '--price-target',
  ...CARD_KIND_LIST.map((kind) => `--${kind.accent}`),
] as const

const GROUND = ['--bg-page', '--bg-rail', '--bg-surface', '--bg-raised', '--bg-hover', '--bg-raised-hover'] as const

/** `theme ink ground` → its ratio, for the record: under 4.5:1 by the owner's ruling, never under 3:1. */
const HOVER_AT_3: Readonly<Record<string, number>> = {
  'dark --text-faint --bg-raised-hover': 3.71,
}

const THEMES: readonly ThemeName[] = THEMES_LIST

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

  it('clears 4.5:1, except exactly the one pair the owner held at 3:1', () => {
    const failing = Object.fromEntries(pairs.filter((pair) => pair.ratio < 4.5).map((pair) => [pair.key, Math.round(pair.ratio * 100) / 100]))
    expect(failing, 'a new pair under 4.5:1 is a defect; a held pair that now passes is removed from HOVER_AT_3').toEqual(HOVER_AT_3)
  })

  it('the held pair still clears the 3:1 floor', () => {
    for (const key of Object.keys(HOVER_AT_3)) expect(pairs.find((pair) => pair.key === key)?.ratio ?? 0, key).toBeGreaterThanOrEqual(3)
  })
})

/**
 * **A filled plan's ground** (UX-11 item 17, D-1065): the theme's profit or loss mixed into the page under a card. Every
 * ink of the matrix is read against the mix as it is painted (`resolveTint`), every theme, at 4.5:1 — with no exception:
 * a card's whole text sits on it. Measured when it was set: 10 % is the largest whole share that holds (the weakest,
 * light's profit on its loss ground, 4.53:1; at 11 % 4.46). Red-proof, this file alone: the tokens at the calendar's 16 %
 * — red (light secondary 4.29, dark faint 4.28, «طلوع»'s danger on its gold 4.24).
 */
const TINTED = ['--ground-profit', '--ground-loss'] as const

const tinted = THEMES.flatMap((theme) => {
  const palette = paletteOf(sheet, theme)
  return TINTED.flatMap((tint) => INK.map((ink) => {
    const [inkHex, groundHex] = [resolveColour(palette, ink), resolveTint(palette, tint, '--bg-page')]
    return { key: `${theme} ${ink} ${tint}`, ratio: inkHex === null || groundHex === null ? 0 : contrastRatio(inkHex, groundHex), resolved: inkHex !== null && groundHex !== null }
  }))
})

describe('every ink on a filled plan’s ground', () => {
  it('reads every tint as painted over the page, in every theme', () => {
    expect(tinted).toHaveLength(THEMES.length * TINTED.length * INK.length)
    expect(tinted.filter((pair) => !pair.resolved).map((pair) => pair.key)).toEqual([])
  })

  it('clears 4.5:1 for every ink, every theme — no pair held lower', () => {
    expect(Object.fromEntries(tinted.filter((pair) => pair.ratio < 4.5).map((pair) => [pair.key, Math.round(pair.ratio * 100) / 100]))).toEqual({})
  })
})

/**
 * **A voice that is off is read at 3:1** (DESK-NOTIFY-1, D-1096; his ruling "off a little fainter"): the `Speaker`'s off
 * ink is an indicator — a glyph whose state he reads, never a word — so WCAG 1.4.11's 3:1, on every ground a speaker sits
 * on (an alert line, the side column's box head, a Settings row, a dialog), every theme. Its on ink is `--text-faint`, in
 * the matrix above at 4.5:1. Red-proof, this file alone: the speaker's off ink pointed at `--text-disabled` — red (dark
 * 2.66 on raised, light 2.996 on surface, «طلوع» 2.93).
 */
const VOICE_OFF = '--voice-off'
const VOICE_GROUNDS = ['--bg-page', '--bg-rail', '--bg-surface', '--bg-raised'] as const

describe('a voice that is off', () => {
  const voices = THEMES.flatMap((theme) => {
    const palette = paletteOf(sheet, theme)
    return VOICE_GROUNDS.map((ground) => {
      const [inkHex, groundHex] = [resolveColour(palette, VOICE_OFF), resolveColour(palette, ground)]
      return { key: `${theme} ${ground}`, ratio: inkHex === null || groundHex === null ? 0 : contrastRatio(inkHex, groundHex) }
    })
  })

  it('clears 3:1 on every ground a speaker sits on, every theme', () => {
    expect(voices).toHaveLength(THEMES.length * VOICE_GROUNDS.length)
    expect(Object.fromEntries(voices.filter((pair) => pair.ratio < 3).map((pair) => [pair.key, Math.round(pair.ratio * 100) / 100]))).toEqual({})
  })

  it('is fainter than the on ink — one step under `--text-faint` on the raised ground, every theme', () => {
    for (const theme of THEMES) {
      const palette = paletteOf(sheet, theme)
      const raised = resolveColour(palette, '--bg-raised') ?? ''
      const [off, on] = [resolveColour(palette, VOICE_OFF) ?? '', resolveColour(palette, '--text-faint') ?? '']
      expect(contrastRatio(off, raised), theme).toBeLessThan(contrastRatio(on, raised))
    }
  })
})
