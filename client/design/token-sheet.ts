/**
 * **`tokens.css` read as palettes** — for the two guard tests that need it, `tokens.test.ts` and
 * `palette-use.test.ts` (13b, PHASE4 spec §4).
 *
 * Pure text in, maps out: no DOM, so the tests stay in Node like every other guard here.
 *
 * ## Why this reads blocks, not the whole file
 *
 * The first reader matched every `--name: value;` in the file into one map. With one palette that was
 * right. With a second it is **silently wrong**: the light block's values overwrite the dark ones in
 * that map, so every "dark" contrast assertion would quietly start checking light colours — and pass or
 * fail about the wrong theme, with nothing to say so. So a palette is the declarations of one top-level
 * rule, and a `:root` nested inside an at-rule (the reduced-motion query) is not a palette at all.
 */

import type { Theme } from '../../shared/theme.ts'

export interface ThemeBlock {
  /** The block's own declarations — what it says over `:root`. */
  readonly declared: ReadonlyMap<string, string>
  readonly body: string
}

export interface TokenSheet {
  /** The bare `:root` — the dark palette, and every token that is not a colour. */
  readonly root: ReadonlyMap<string, string>
  readonly rootBody: string
  /**
   * Every `:root[data-theme='name']` block, by its name — light and «طلوع» today (THEME-1, D-1021). Read by the
   * attribute's value rather than from a list, so a block the app cannot choose is a finding (`theme.test.ts` holds
   * these names and `shared/theme.ts`'s list equal) rather than a palette no test reads.
   */
  readonly themes: ReadonlyMap<string, ThemeBlock>
}

/** A theme the guards judge: dark, which is `:root`, or the name of a block — `shared/theme.ts`'s list. */
export type ThemeName = Theme

/**
 * **Where the two CSS lints step aside** (DS-1, D-817) — `palette-use.test.ts` (raw colour) and
 * `logical-properties.test.ts` (physical left/right) both read it, so the exemption is one list. Chart internals are
 * LTR in both locales by rule (`UI_DESIGN_SYSTEM.md` §6) and draw series in their own colours; fonts are files, not
 * styling. Here rather than in a module of its own: two test files share it, and a test file cannot import another.
 */
export const CSS_LINT_ALLOWLIST: readonly RegExp[] = [/(?:^|\/)charts\//, /^client\/design\/fonts\//]

export const isLintAllowlisted = (path: string): boolean => CSS_LINT_ALLOWLIST.some((pattern) => pattern.test(path))

const THEME_SELECTOR = /^:root\[data-theme=(["'])([\w-]+)\1\]$/
const HEX = /^#[0-9a-f]{6}$/i

/** Comments out, each replaced by spaces so nothing after it moves. */
export function withoutComments(css: string): string {
  return css.replaceAll(/\/\*[\s\S]*?\*\//g, (comment) => comment.replaceAll(/\S/g, ' '))
}

/** Every top-level `selector { body }`. An at-rule is one block whose body holds its nested rules. */
function topLevelBlocks(css: string): { selector: string; body: string }[] {
  const text = withoutComments(css)
  const blocks: { selector: string; body: string }[] = []
  let depth = 0
  let selectorStart = 0
  let bodyStart = 0
  let selector = ''

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '{') {
      if (depth === 0) {
        selector = text.slice(selectorStart, index).trim()
        bodyStart = index + 1
      }
      depth += 1
    } else if (character === '}') {
      depth -= 1
      if (depth === 0) {
        blocks.push({ selector, body: text.slice(bodyStart, index) })
        selectorStart = index + 1
      }
    }
  }
  return blocks
}

function customProperties(body: string): Map<string, string> {
  const declared = new Map<string, string>()
  for (const match of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    const [, name, value] = match
    if (name !== undefined && value !== undefined) declared.set(name, value.trim())
  }
  return declared
}

export function readTokenSheet(css: string): TokenSheet {
  const blocks = topLevelBlocks(css)
  const rootBody = blocks.filter((block) => block.selector === ':root').map((block) => block.body).join('\n')
  const bodies = new Map<string, string[]>()
  for (const block of blocks) {
    const name = THEME_SELECTOR.exec(block.selector)?.[2]
    if (name !== undefined) bodies.set(name, [...(bodies.get(name) ?? []), block.body])
  }
  const themes = new Map([...bodies].map(([name, parts]) => {
    const body = parts.join('\n')
    return [name, { declared: customProperties(body), body }] as const
  }))
  return { root: customProperties(rootBody), rootBody, themes }
}

/** A theme's own block, or an empty one; the guard that needs it to exist asks `sheet.themes` itself (parity). */
export function themeBlock(sheet: TokenSheet, theme: string): ThemeBlock {
  return sheet.themes.get(theme) ?? { declared: new Map(), body: '' }
}

/**
 * The declarations in force under a theme. Every theme but dark is the root overlaid by its own block — which is how
 * the cascade applies it, and why a token a block forgets is *inherited from dark* rather than missing. That
 * inheritance is exactly what the parity test exists to refuse.
 */
export function paletteOf(sheet: TokenSheet, theme: ThemeName): ReadonlyMap<string, string> {
  return theme === 'dark' ? sheet.root : new Map([...sheet.root, ...themeBlock(sheet, theme).declared])
}

/** A token followed through `var()` to a `#rrggbb` colour, or `null`. */
export function resolveColour(palette: ReadonlyMap<string, string>, name: string, depth = 0): string | null {
  if (depth > 10) return null
  const value = palette.get(name)
  if (value === undefined) return null

  const reference = /^var\((--[\w-]+)\)$/.exec(value)
  if (reference?.[1] !== undefined) return resolveColour(palette, reference[1], depth + 1)

  return HEX.test(value) ? value : null
}

const TINT = /^color-mix\(in srgb, var\((--[\w-]+)\) (\d+(?:\.\d+)?)%, transparent\)$/

/**
 * **A tint as it is painted** (UX-11 item 17, D-1065): a token `color-mix(in srgb, var(--x) N%, transparent)` laid over
 * the ground beneath it is, channel by channel, N % of the colour and the rest the ground — what an ink on it is read
 * against. `null` for any token of another shape, or a colour or ground that does not resolve: a finding, never a guess.
 */
export function resolveTint(palette: ReadonlyMap<string, string>, name: string, under: string): string | null {
  const match = TINT.exec(palette.get(name) ?? '')
  const [colour, ground] = [resolveColour(palette, match?.[1] ?? ''), resolveColour(palette, under)]
  if (match?.[2] === undefined || colour === null || ground === null) return null
  const share = Number(match[2]) / 100
  const channels = (hex: string): number[] => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
  const [tint, base] = [channels(colour), channels(ground)]
  return `#${tint.map((c, index) => Math.round(share * c + (1 - share) * (base[index] ?? 0)).toString(16).padStart(2, '0')).join('')}`
}

/**
 * **The raw ramp**: every token declared as a literal colour in any palette, except the card-kind
 * accents, which the registry names and components are meant to use (ARCHITECTURE.md §3). Derived
 * rather than listed, so a theme's ramp added under a new name is guarded the day it lands.
 */
export function rawPaletteNames(sheet: TokenSheet, accents: readonly string[]): Set<string> {
  const accentSet = new Set(accents)
  const declared = [...sheet.root, ...[...sheet.themes.values()].flatMap((block) => [...block.declared])]
  return new Set(declared.filter(([name, value]) => HEX.test(value) && !accentSet.has(name)).map(([name]) => name))
}

/**
 * **The tokens a theme must say for itself**: each root token that points straight at the raw ramp, and
 * each kind accent. An alias of another semantic token (`--today-mark: var(--text-faint)`) follows that
 * token into every theme on its own, so demanding it again would only invite the two to drift.
 */
export function themedTokenNames(sheet: TokenSheet, accents: readonly string[]): string[] {
  const raw = rawPaletteNames(sheet, accents)
  const accentSet = new Set(accents)
  return [...sheet.root]
    .filter(([name, value]) => accentSet.has(name) || raw.has(/^var\((--[\w-]+)\)$/.exec(value)?.[1] ?? ''))
    .map(([name]) => name)
}

export function relativeLuminance(hex: string): number {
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

export function contrastRatio(a: string, b: string): number {
  const [lighter, darker] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05)
}

/**
 * HSL saturation, 0–1 — how much colour a colour carries (14f). The compliance tone is held to be **quieter than
 * profit** by this number, so "not the money colours" is asserted rather than eyeballed (D-031, extended).
 */
export function saturation(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16)
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => c / 255)
  const max = Math.max(...channels)
  const min = Math.min(...channels)
  const lightness = (max + min) / 2
  if (max === min) return 0
  return lightness > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min)
}
