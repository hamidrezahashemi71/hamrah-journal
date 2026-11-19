/**
 * **The themes, one list** (THEME-1, D-1021). Dark (`:root`), light (`:root[data-theme='light']`) and «طلوع»
 * (`:root[data-theme='sunrise']`, his MetaTrader chart's colours) — each a block of `client/design/tokens.css`, and
 * `client/app/theme.test.ts` holds this list and those blocks equal both ways.
 *
 * In `shared/` because the theme crosses the wire: the page tells the tips route which palette the server-drawn
 * window should wear (`shared/tips/wire.ts`), and the server reads that block of the sheet (`server/tips/palette.ts`).
 * One list, so a theme the page can choose is never a 400 at the route or a dark window beside a navy page.
 */
export const THEMES = ['dark', 'light', 'sunrise'] as const

export type Theme = (typeof THEMES)[number]

/** A value from storage, a URL or an attribute, as a theme — or `null` when it names none. */
export function themeOf(value: string | null | undefined): Theme | null {
  return THEMES.find((theme) => theme === value) ?? null
}
