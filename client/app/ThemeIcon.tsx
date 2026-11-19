import type { Theme } from './theme.ts'

/** The picture's name, for a spec to ask which theme the button shows without reading its drawing. */
export const THEME_ICON: Readonly<Record<Theme, string>> = { dark: 'moon', light: 'sun', sunrise: 'candles' }

/**
 * **The theme in force, as a picture** (UX-3, D-441): a moon for dark, a sun for light, and — for «طلوع», his chart's
 * colours (THEME-1, D-1023) — two candles, one up and one down. Small drawings rather than an icon dependency, stroked
 * in `currentColor` so they follow the button's own colour in every palette.
 *
 * `aria-hidden`: the button that shows one is named for what a press does, and a screen reader has no use for the shape.
 */
export function ThemeIcon({ theme }: { theme: Theme }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <Drawing theme={theme} />
    </svg>
  )
}

function Drawing({ theme }: { theme: Theme }) {
  switch (theme) {
    case 'dark':
      return <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />
    case 'light':
      return (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </>
      )
    case 'sunrise':
      return (
        <>
          <rect x="5" y="6" width="4" height="9" rx="1" />
          <rect x="15" y="10" width="4" height="8" rx="1" />
          <path d="M7 3v3M7 15v5M17 6v4M17 18v3" />
        </>
      )
  }
}
