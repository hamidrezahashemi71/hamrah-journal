import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import { TAG_COLOURS } from '../../shared/schemas/tag.ts'
import { THEMES as THEME_LIST } from '../../shared/theme.ts'
import { contrastRatio, paletteOf, readTokenSheet, resolveColour, saturation, themeBlock, themedTokenNames, type ThemeName } from './token-sheet.ts'

/**
 * Guard tests for the design system. Pure Node — they read the stylesheet as text, so there is
 * no jsdom and no component-test layer (ARCHITECTURE.md §7 has three layers and none of them is
 * component-level).
 *
 * **Every assertion runs against every palette** (13b, PHASE4 spec §4; «طلوع» since THEME-1, D-1021). Extended before
 * the light palette was written, and seen to fail for its missing values first: a light theme that fails day 10's
 * contrast floors is not shipped, and writing the palette first then adjusting this file to suit is how a contrast
 * guarantee becomes a comment. The reader moved to `token-sheet.ts`, which says why a whole-file read would
 * have checked the wrong theme without a word.
 */

const CSS = fs.readFileSync(fileURLToPath(new URL('./tokens.css', import.meta.url)), 'utf8')
const sheet = readTokenSheet(CSS)
const ACCENTS = CARD_KIND_LIST.map((kind) => `--${kind.accent}`)
const THEMES: readonly { theme: ThemeName }[] = THEME_LIST.map((theme) => ({ theme }))

/**
 * **The themes whose equity curve brings no hue of its own** (law 8's character, STATS-1A). A theme of its own may give
 * the curve a colour (his ruling for «طلوع»: the chart's green, D-1022); the other rules of the chart hold in every one.
 */
const CURVE_IN_TEXT_INK: readonly ThemeName[] = ['dark', 'light']

/** Each theme block's `color-scheme` — what the browser's own parts follow (a scrollbar, a date picker, a select's list). */
const SCHEME: Readonly<Record<Exclude<ThemeName, 'dark'>, 'light' | 'dark'>> = { light: 'light', sunrise: 'dark' }

/**
 * Semantic tokens `:root` writes as literal colours — so `themedTokenNames`, which cannot tell them from the ramp, does
 * not demand them — that a theme must still say, or it wears dark's chips and dark's dim.
 */
const ALSO_THEMED = ['--tag-blue', '--tag-teal', '--tag-violet', '--tag-slate', '--backdrop', '--clock-gold'] as const

describe.each(THEMES)('the $theme palette', ({ theme }) => {
  const properties = paletteOf(sheet, theme)
  const colour = (name: string): string => resolveColour(properties, name) ?? '#000000'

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
        expect(resolveColour(properties, `--${accent}`)).toMatch(/^#[0-9a-f]{6}$/i)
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
  const BACKGROUNDS = ['--bg-page', '--bg-surface', '--bg-raised'] as const
  const TEXT_ON_TOP = ['--text-primary', '--text-secondary', '--profit', '--loss', '--danger', ...ACCENTS] as const

  describe('contrast clears WCAG AA', () => {
    const pairs = BACKGROUNDS.flatMap((background) => TEXT_ON_TOP.map((text) => ({ background, text })))

    it.each(pairs)('$text on $background is at least 4.5:1', ({ background, text }) => {
      const backgroundHex = resolveColour(properties, background)
      const textHex = resolveColour(properties, text)

      expect(backgroundHex, `${background} must resolve to a colour`).not.toBeNull()
      expect(textHex, `${text} must resolve to a colour`).not.toBeNull()

      expect(contrastRatio(textHex ?? '#000000', backgroundHex ?? '#000000')).toBeGreaterThanOrEqual(4.5)
    })

    /** Borders are not text, so they answer to the 3:1 non-text rule instead. */
    it('the border is visible against the surfaces it separates', () => {
      expect(contrastRatio(colour('--border-strong'), colour('--bg-page'))).toBeGreaterThanOrEqual(1.8)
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
      for (const ground of ['--bg-raised', '--bg-surface'] as const) {
        expect(contrastRatio(colour('--border-control'), colour(ground)), `--border-control on ${ground}`).toBeGreaterThanOrEqual(3)
      }
    })

    /**
     * The direction of the pair, not just its contrast.
     *
     * `--border-control` is lighter than `--border-strong`, which used to be the control's hover
     * step — so reusing that token for hover would have made the border go *darker* when pointed
     * at. A contrast floor alone would have passed that happily. This asserts the step brightens.
     *
     * **Restated for two themes on 13b**: the hover step moves the edge *away from the ground*. On a dark
     * ground both edges are lighter than it, so more contrast is exactly "brighter" — the day-10 assertion
     * unchanged in meaning. On a light ground it means darker, which "brighter" would have got backwards.
     */
    it('hovering a control moves its edge further from the ground rather than closer', () => {
      const ground = colour('--bg-raised')
      expect(contrastRatio(colour('--border-control-hover'), ground)).toBeGreaterThan(contrastRatio(colour('--border-control'), ground))
    })
  })

  /**
   * **What 13b's two themes put on screen that no assertion covered.** Each was safe on dark by accident
   * of a raw ink value in a component; once the colour is a token that changes with the theme, the floor
   * has to be written down or the light theme can break it silently.
   */
  /**
   * **His tags' eight chip colours** (FIELD-1D, D-596): a chip's border and dot, never its text (which stays
   * `--text-primary`) — so the non-text floor of SC 1.4.11, 3:1, on every ground a card sits on, in both themes.
   */
  describe('every chip colour of the tag palette', () => {
    it.each(TAG_COLOURS.flatMap((key) => ['--bg-page', '--bg-surface', '--bg-raised'].map((ground) => ({ key, ground }))))('--tag-$key is at least 3:1 on $ground', ({ key, ground }) => {
      expect(resolveColour(properties, `--tag-${key}`), `--tag-${key} must resolve to a colour`).toMatch(/^#[0-9a-f]{6}$/i)
      expect(contrastRatio(colour(`--tag-${key}`), colour(ground))).toBeGreaterThanOrEqual(3)
    })

    it.each(['--bg-page', '--bg-surface', '--bg-raised'])('★ on a starred card is at least 3:1 on %s', (ground) => {
      expect(contrastRatio(colour('--star'), colour(ground))).toBeGreaterThanOrEqual(3)
    })
  })

  /**
   * **The equity chart's lines** (STATS-1A, D-900): non-text marks, so SC 1.4.11's 3:1 on the grounds the page sits on,
   * in every theme; and never a money colour — the R31/R30 lines are the caution's rust, not the loss colour.
   */
  describe('the equity chart', () => {
    const LINES = ['--chart-balance', '--chart-equity', '--chart-peak', '--chart-limit'] as const
    it.each(LINES.flatMap((line) => ['--bg-page', '--bg-surface'].map((ground) => ({ line, ground }))))('$line is at least 3:1 on $ground', ({ line, ground }) => {
      expect(resolveColour(properties, line), `${line} must resolve to a colour`).toMatch(/^#[0-9a-f]{6}$/i)
      expect(contrastRatio(colour(line), colour(ground))).toBeGreaterThanOrEqual(3)
    })

    it.each(LINES)('%s is neither profit nor loss', (line) => {
      expect([colour('--profit'), colour('--loss')]).not.toContain(colour(line))
    })

    /**
     * No new hue (law 8): the two lines under the curve are the text's own neutrals, and the one toned line is the
     * caution's quiet rust — in every theme. The curve itself is the text's primary ink where the theme keeps law 8's
     * character; a theme of its own may give it a hue (D-1022), never a money colour (above).
     */
    it('brings no hue of its own under the curve', () => {
      expect(['--chart-equity', '--chart-peak'].map(colour)).toEqual(['--text-secondary', '--text-faint'].map(colour))
      expect(colour('--chart-limit')).toBe(colour('--caution'))
      expect(saturation(colour('--chart-limit'))).toBeLessThanOrEqual(saturation(colour('--profit')) / 2)
    })

    it.runIf(CURVE_IN_TEXT_INK.includes(theme))('draws the curve in the text ink', () => {
      expect(colour('--chart-balance')).toBe(colour('--text-primary'))
    })

    /**
     * **The outcome split's blocks** (STATS-1C B3; THEME-1 D-1022, his item 3): two neighbours are told apart by
     * lightness, never by hue alone — at least 1.5:1 between them — and the count drawn on each in the page's ground
     * reads at 4.5:1. Until THEME-1 only a comment in `Segment.module.css` said so.
     */
    it('tells the outcome blocks apart by lightness, and their counts read', () => {
      expect(contrastRatio(colour('--chart-block-a'), colour('--chart-block-b'))).toBeGreaterThanOrEqual(1.5)
      for (const block of ['--chart-block-a', '--chart-block-b']) {
        expect(contrastRatio(colour('--bg-page'), colour(block)), `the count on ${block}`).toBeGreaterThanOrEqual(4.5)
      }
    })

    it('draws its grid in the hairline every surface already uses', () => {
      expect(colour('--chart-grid')).toBe(colour('--border'))
    })
  })

  describe('the tokens a second theme moved out of the components', () => {
    it.each(['--bg-page', '--bg-surface', '--bg-raised'])('the focus ring is at least 3:1 on %s', (ground) => {
      expect(contrastRatio(colour('--focus-ring'), colour(ground))).toBeGreaterThanOrEqual(3)
    })

    it.each(['--accent-fill', '--accent-fill-hover'])('a primary button reads at 4.5:1 on %s', (fill) => {
      expect(resolveColour(properties, fill), `${fill} must resolve to a colour`).not.toBeNull()
      expect(contrastRatio(colour('--on-accent-fill'), colour(fill))).toBeGreaterThanOrEqual(4.5)
    })

    it('a secondary button still reads at 4.5:1 when hovered', () => {
      expect(resolveColour(properties, '--bg-raised-hover'), '--bg-raised-hover must resolve').not.toBeNull()
      expect(contrastRatio(colour('--text-primary'), colour('--bg-raised-hover'))).toBeGreaterThanOrEqual(4.5)
    })

    /** Today's rule under its tab is the only thing marking today: a non-text indicator, on either tab ground. */
    it.each(['--bg-surface', '--bg-raised'])("today's mark is at least 3:1 on %s", (ground) => {
      expect(resolveColour(properties, '--today-mark'), '--today-mark must resolve').not.toBeNull()
      expect(contrastRatio(colour('--today-mark'), colour(ground))).toBeGreaterThanOrEqual(3)
    })

    /**
     * The mark's hollow bar is a stroke and nothing else — `brand/preview.png` draws it bone on dark and
     * near-black on light because on the wrong ground it disappears. The toolbar is `--bg-surface`.
     */
    it("the mark's stroke is at least 3:1 on the toolbar", () => {
      expect(resolveColour(properties, '--mark-stroke'), '--mark-stroke must resolve').not.toBeNull()
      expect(contrastRatio(colour('--mark-stroke'), colour('--bg-surface'))).toBeGreaterThanOrEqual(3)
    })

    /**
     * The day's clock's one token (CLOCK-1, D-1167): its minute hand, its gold batons and the LED's lit digits are read —
     * on the dial (`--bg-surface`) and on the page around it. The brand gold fails on paper (2.22:1); light deepens it.
     */
    it.each(['--bg-surface', '--bg-page'])("the clock's gold is at least 3:1 on %s", (ground) => {
      expect(resolveColour(properties, '--clock-gold'), '--clock-gold must resolve').not.toBeNull()
      expect(contrastRatio(colour('--clock-gold'), colour(ground))).toBeGreaterThanOrEqual(3)
    })
  })

  /**
   * **A rule kept has a tone of its own, and it is not the colour of money** (14f, D-222 — D-031 extended). A news
   * day's amber (WRAP-2, D-567) is held to the same: a mark that is read, never one that shouts — and so is the
   * simulator's orchid (SIM-3, D-758), which must also never be the caution's colour (below).
   *
   * Extended before the token existed, and seen to fail for it. Green already means profit here; a well-sized
   * plan that lost and a trade that made money must not wear the same colour. So the tone is readable text on
   * every ground, is neither money colour, carries at most half the saturation of profit, and still carries more
   * than the neutral secondary text — a tone, not a grey.
   */
  describe.each(['--compliance-within', '--news', '--mood-heated', '--practice'])('the quiet tone %s', (TONE) => {

    it.each(BACKGROUNDS)(`${TONE} reads at 4.5:1 on %s`, (ground) => {
      expect(resolveColour(properties, TONE), `${TONE} must resolve to a colour`).not.toBeNull()
      expect(contrastRatio(colour(TONE), colour(ground))).toBeGreaterThanOrEqual(4.5)
    })

    it('is neither of the money colours', () => {
      expect(resolveColour(properties, TONE), `${TONE} must resolve to a colour`).not.toBeNull()
      expect(colour(TONE).toLowerCase()).not.toBe(colour('--profit').toLowerCase())
      expect(colour(TONE).toLowerCase()).not.toBe(colour('--loss').toLowerCase())
    })

    it('is quieter than profit, and still more than a neutral', () => {
      expect(resolveColour(properties, TONE), `${TONE} must resolve to a colour`).not.toBeNull()
      expect(saturation(colour(TONE))).toBeLessThanOrEqual(saturation(colour('--profit')) / 2)
      expect(saturation(colour(TONE))).toBeGreaterThan(saturation(colour('--text-secondary')))
    })
  })

  /** The simulator's band (SIM-3, D-758) is told from a caution and from every card kind by its colour as well as its words. */
  it("the practice colour is neither the caution's nor any card kind's", () => {
    for (const other of ['--caution', ...ACCENTS]) expect(colour('--practice').toLowerCase(), other).not.toBe(colour(other).toLowerCase())
  })

  /**
   * **What says no is never the profit colour, and a caution is neither what says no nor a loss** (THEME-1, D-1022;
   * GREEN-3: a ⚠ row is told from a ✖ row by more than its mark). In dark and light `--danger` is the loss colour; in
   * «طلوع» it is the chart's red while the loss is gold.
   */
  it('keeps what says no, a caution and money apart', () => {
    expect(colour('--danger').toLowerCase()).not.toBe(colour('--profit').toLowerCase())
    expect(colour('--caution').toLowerCase()).not.toBe(colour('--danger').toLowerCase())
    expect(colour('--caution').toLowerCase()).not.toBe(colour('--loss').toLowerCase())
  })

  /**
   * **A plan's three prices** (UX-12 item 10, D-1109) are told apart by value as well as by their marks, and none is the
   * profit colour: a target drawn in it would read as money made on a plan that lost. (In «طلوع» the entry IS the loss's
   * gold, as on his chart — said in D-1109, carried by «E».) Red-proof, this file alone: dark's target at `--jade` — red.
   */
  it('tells a plan’s three prices apart, and none is the profit colour', () => {
    const prices = ['--price-entry', '--price-stop', '--price-target'].map((name) => {
      expect(resolveColour(properties, name), `${name} must resolve to a colour`).not.toBeNull()
      return colour(name).toLowerCase()
    })
    expect(new Set(prices).size).toBe(3)
    expect(prices).not.toContain(colour('--profit').toLowerCase())
  })

  /** A text link (D-1022) is declared only by a theme that colours its links; where it is, it reads on every ground. */
  it.runIf(properties.has('--link')).each(['--bg-page', '--bg-rail', '--bg-surface', '--bg-raised', '--bg-hover', '--bg-raised-hover'])('a link reads at 4.5:1 on %s', (ground) => {
    expect(contrastRatio(colour('--link'), colour(ground))).toBeGreaterThanOrEqual(4.5)
  })
})

/**
 * **Every theme is a whole palette, not a patch over dark.** The cascade fills any token a theme's block forgets
 * with the dark value, so a missing one is not an error on screen — it is dark ink on a light page, in
 * whatever corner uses it. Every token that points straight at the raw ramp, and every kind accent, is
 * therefore said again by each theme. Aliases of another semantic token follow on their own (`token-sheet.ts`).
 */
describe.each(Object.entries(SCHEME).map(([theme, scheme]) => ({ theme, scheme })))('the $theme palette says every themed token for itself', ({ theme, scheme }) => {
  const block = themeBlock(sheet, theme)

  it('there is a block for it', () => {
    expect(sheet.themes.has(theme), `tokens.css has a :root[data-theme='${theme}'] block`).toBe(true)
  })

  it.each([...themedTokenNames(sheet, ACCENTS), ...ALSO_THEMED])(`%s is declared for ${theme}`, (name) => {
    expect(block.declared.has(name), `${name} is inherited from the dark palette`).toBe(true)
  })

  it('names its colour scheme', () => {
    expect(block.body).toMatch(new RegExp(`color-scheme\\s*:\\s*${scheme}\\s*;`))
  })
})

it('dark names its colour scheme', () => {
  expect(sheet.rootBody).toMatch(/color-scheme\s*:\s*dark\s*;/)
})
