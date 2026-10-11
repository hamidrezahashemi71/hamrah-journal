import type { Theme } from './theme.ts'

/**
 * **The theme in force, as a picture** (UX-3, D-441): a moon for dark, a sun for light. Two small drawings rather than
 * an icon dependency, stroked in `currentColor` so they follow the button's own colour in both palettes.
 *
 * `aria-hidden`: the button that shows one is named for what a press does, and a screen reader has no use for the shape.
 */
export function ThemeIcon({ theme }: { theme: Theme }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {theme === 'dark' ? (
        <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" />
      ) : (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </>
      )}
    </svg>
  )
}
