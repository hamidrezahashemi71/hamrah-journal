import type { Theme } from '../../shared/theme.ts'

/**
 * **The tip window's colours, read from the app's own token sheet** (MENTOR-1B, the owner's ruling R1: "the app's
 * colours") — `client/design/tokens.css` stays the one place a colour is written (`palette-use.test.ts`); the window is
 * handed the resolved values of six semantic tokens for the theme the page last reported — any of `shared/theme.ts`'s:
 * dark is `:root`, every other its own `:root[data-theme='…']` block over it, as the cascade lays them (D-1021). Pure: the
 * sheet's text in, six hex colours out, or null when one does not resolve to a plain hex (the window is then not shown,
 * and said).
 */
export interface TipPalette {
  /** `--bg-raised`: a raised box's ground, as the toast's. */
  readonly ground: string
  /** `--border-strong`: its edge. */
  readonly edge: string
  /** `--text-primary`: his words. */
  readonly ink: string
  /** `--text-secondary`: the mentor's name. */
  readonly quiet: string
  /** `--bg-raised-hover`: a button pointed at. */
  readonly hover: string
  /** `--danger`: a notice's ✖ — a refused cancel (EXEC-CANCEL-1, scope-warden's cut 9: exactly the page's error toast). */
  readonly mark: string
}

const TOKENS: Readonly<Record<keyof TipPalette, string>> = {
  ground: '--bg-raised', edge: '--border-strong', ink: '--text-primary', quiet: '--text-secondary', hover: '--bg-raised-hover', mark: '--danger',
}

/** The custom properties declared in the first block opened by `selector`. */
function declarations(sheet: string, selector: string): Map<string, string> {
  const start = sheet.indexOf(`${selector} {`)
  const found = new Map<string, string>()
  if (start < 0) return found
  const body = sheet.slice(sheet.indexOf('{', start) + 1, sheet.indexOf('}', start))
  for (const match of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/gu)) found.set(match[1] ?? '', (match[2] ?? '').trim())
  return found
}

export function tipPalette(sheet: string, theme: Theme): TipPalette | null {
  const dark = declarations(sheet, ':root')
  const own = theme === 'dark' ? new Map<string, string>() : declarations(sheet, `:root[data-theme='${theme}']`)
  const resolve = (name: string, depth: number): string | null => {
    const value = own.get(name) ?? dark.get(name)
    if (value === undefined || depth > 8) return null
    if (/^#[0-9a-f]{6}$/iu.test(value)) return value
    const alias = /^var\((--[\w-]+)\)$/u.exec(value)
    return alias === null ? null : resolve(alias[1] ?? '', depth + 1)
  }
  const entries = Object.entries(TOKENS).map(([key, token]) => [key, resolve(token, 0)] as const)
  return entries.every(([, value]) => value !== null) ? (Object.fromEntries(entries) as unknown as TipPalette) : null
}
