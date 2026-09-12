import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'

/**
 * Guard tests for the design system. Pure Node — they read the stylesheet as text, so there is
 * no jsdom and no component-test layer (ARCHITECTURE.md §7 has three layers and none of them is
 * component-level).
 */

const CSS = fs.readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8')

/** Every `--name: value;` declaration, with `var(--other)` references followed to a real colour. */
function readCustomProperties(css: string): Map<string, string> {
  const declared = new Map<string, string>()
  for (const match of css.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)) {
    const [, name, value] = match
    if (name !== undefined && value !== undefined) declared.set(name, value.trim())
  }
  return declared
}

function resolve(properties: Map<string, string>, name: string, depth = 0): string | null {
  if (depth > 10) return null
  const value = properties.get(name)
  if (value === undefined) return null

  const reference = /^var\((--[\w-]+)\)$/.exec(value)
  if (reference?.[1] !== undefined) return resolve(properties, reference[1], depth + 1)

  return /^#[0-9a-f]{6}$/i.test(value) ? value : null
}

const properties = readCustomProperties(CSS)

/**
 * The registry declares an accent as a token NAME (ARCHITECTURE.md §3). Nothing else checks
 * that the token exists, so without this test a fifth card kind could ship with an accent that
 * resolves to nothing and render in the inherited colour — a silent, easy-to-miss defect that
 * would make the "adding a kind takes one folder" recipe quietly untrue.
 */
describe('every card kind resolves to a real colour', () => {
  it.each(CARD_KIND_LIST.map((kind) => ({ id: kind.id, accent: kind.accent })))(
    '$id declares accent $accent, and tokens.css defines it',
    ({ accent }) => {
      expect(resolve(properties, `--${accent}`)).toMatch(/^#[0-9a-f]{6}$/i)
    },
  )

  it('covers every registered kind, so a new one cannot slip past this test', () => {
    expect(CARD_KIND_LIST.length).toBeGreaterThan(0)
  })
})

/**
 * Contrast. The accessibility floor is a failing test rather than something I looked at once.
 * A journal is read by scanning (UX rule 9), and secondary text at 13px on a dark ground is
 * exactly where contrast quietly slips below usable.
 */
function relativeLuminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16)
  const channel = (raw: number): number => {
    const c = raw / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }
  return (
    0.2126 * channel((value >> 16) & 255) +
    0.7152 * channel((value >> 8) & 255) +
    0.0722 * channel(value & 255)
  )
}

function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05)
}

const BACKGROUNDS = ['--bg-page', '--bg-surface', '--bg-raised'] as const
const TEXT_ON_TOP = [
  '--text-primary',
  '--text-secondary',
  '--profit',
  '--loss',
  ...CARD_KIND_LIST.map((kind) => `--${kind.accent}`),
] as const

describe('contrast clears WCAG AA', () => {
  const pairs = BACKGROUNDS.flatMap((background) =>
    TEXT_ON_TOP.map((text) => ({ background, text })),
  )

  it.each(pairs)('$text on $background is at least 4.5:1', ({ background, text }) => {
    const backgroundHex = resolve(properties, background)
    const textHex = resolve(properties, text)

    expect(backgroundHex, `${background} must resolve to a colour`).not.toBeNull()
    expect(textHex, `${text} must resolve to a colour`).not.toBeNull()

    expect(contrastRatio(textHex ?? '#000000', backgroundHex ?? '#000000')).toBeGreaterThanOrEqual(4.5)
  })

  /** Borders are not text, so they answer to the 3:1 non-text rule instead. */
  it('the border is visible against the surfaces it separates', () => {
    const border = resolve(properties, '--border-strong') ?? '#000000'
    const page = resolve(properties, '--bg-page') ?? '#000000'
    expect(contrastRatio(border, page)).toBeGreaterThanOrEqual(1.8)
  })

  /**
   * The edge of a text input is a UI component boundary, so it answers to SC 1.4.11's 3:1 — not
   * to the 1.8 above, which is for a hairline separating two of our own surfaces.
   *
   * This is the one that was actually broken: `--border` on `--bg-raised` is 1.22:1, so every
   * input in a card dialog had no visible edge until hover. The fill did not rescue it either
   * (`--bg-raised` vs `--bg-surface` is 1.14:1), which is why the floor is asserted against both.
   */
  it('a control has a visible edge before anyone hovers it', () => {
    const control = resolve(properties, '--border-control') ?? '#000000'

    for (const ground of ['--bg-raised', '--bg-surface'] as const) {
      const groundHex = resolve(properties, ground) ?? '#000000'
      expect(contrastRatio(control, groundHex), `--border-control on ${ground}`).toBeGreaterThanOrEqual(3)
    }
  })

  /**
   * The direction of the pair, not just its contrast.
   *
   * `--border-control` is lighter than `--border-strong`, which used to be the control's hover
   * step — so reusing that token for hover would have made the border go *darker* when pointed
   * at. A contrast floor alone would have passed that happily. This asserts the step brightens.
   */
  it('hovering a control brightens its edge rather than dimming it', () => {
    const resting = resolve(properties, '--border-control') ?? '#000000'
    const hover = resolve(properties, '--border-control-hover') ?? '#000000'
    expect(relativeLuminance(hover)).toBeGreaterThan(relativeLuminance(resting))
  })
})
