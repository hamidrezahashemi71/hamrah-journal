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

export interface TokenSheet {
  /** The bare `:root` — the dark palette, and every token that is not a colour. */
  readonly root: ReadonlyMap<string, string>
  /** `:root[data-theme="light"]`'s own declarations — empty when there is no such block. */
  readonly light: ReadonlyMap<string, string>
  readonly rootBody: string
  /** `null` when the sheet has no light block, which is a finding rather than an empty palette. */
  readonly lightBody: string | null
}

export type ThemeName = 'dark' | 'light'

/**
 * **Where the two CSS lints step aside** (DS-1, D-817) — `palette-use.test.ts` (raw colour) and
 * `logical-properties.test.ts` (physical left/right) both read it, so the exemption is one list. Chart internals are
 * LTR in both locales by rule (`UI_DESIGN_SYSTEM.md` §6) and draw series in their own colours; fonts are files, not
 * styling. Here rather than in a module of its own: two test files share it, and a test file cannot import another.
 */
export const CSS_LINT_ALLOWLIST: readonly RegExp[] = [/(?:^|\/)charts\//, /^client\/design\/fonts\//]

export const isLintAllowlisted = (path: string): boolean => CSS_LINT_ALLOWLIST.some((pattern) => pattern.test(path))

const LIGHT_SELECTOR = /^:root\[data-theme=(["'])light\1\]$/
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
  const lightBlocks = blocks.filter((block) => LIGHT_SELECTOR.test(block.selector))
  const lightBody = lightBlocks.length === 0 ? null : lightBlocks.map((block) => block.body).join('\n')
  return {
    root: customProperties(rootBody),
    light: customProperties(lightBody ?? ''),
    rootBody,
    lightBody,
  }
}

/**
 * The declarations in force under a theme. Light is the root overlaid by the light block — which is how
 * the cascade applies it, and why a token the light block forgets is *inherited from dark* rather than
 * missing. That inheritance is exactly what the parity test exists to refuse.
 */
export function paletteOf(sheet: TokenSheet, theme: ThemeName): ReadonlyMap<string, string> {
  return theme === 'dark' ? sheet.root : new Map([...sheet.root, ...sheet.light])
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

/**
 * **The raw ramp**: every token declared as a literal colour in either palette, except the card-kind
 * accents, which the registry names and components are meant to use (ARCHITECTURE.md §3). Derived
 * rather than listed, so a light ramp added under a new name is guarded the day it lands.
 */
export function rawPaletteNames(sheet: TokenSheet, accents: readonly string[]): Set<string> {
  const accentSet = new Set(accents)
  return new Set(
    [...sheet.root, ...sheet.light].filter(([name, value]) => HEX.test(value) && !accentSet.has(name)).map(([name]) => name),
  )
}

/**
 * **The tokens a theme must say for itself**: each root token that points straight at the raw ramp, and
 * each kind accent. An alias of another semantic token (`--today-mark: var(--text-faint)`) follows that
 * token into light on its own, so demanding it again would only invite the two to drift.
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
