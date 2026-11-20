import { Icon, type IconName } from '../design/icons/index.ts'
import type { Theme } from './theme.ts'

/** The picture's name, for a spec to ask which theme the button shows without reading its drawing. */
export const THEME_ICON: Readonly<Record<Theme, string>> = { dark: 'moon', light: 'sun', sunrise: 'candles' }

/** Each theme's drawing in the pack (ICON-1, D-1049). */
const DRAWING: Readonly<Record<Theme, IconName>> = { dark: 'moon', light: 'sun', sunrise: 'candles' }

/**
 * **The theme in force, as a picture** (UX-3, D-441): a moon for dark, a sun for light, and — for «طلوع», his chart's
 * colours (THEME-1, D-1023) — two candles, one up and one down. The drawings are the pack's (`design/icons`), stroked
 * in `currentColor` so they follow the button's own colour in every palette.
 *
 * `aria-hidden`: the button that shows one is named for what a press does, and a screen reader has no use for the shape.
 */
export function ThemeIcon({ theme }: { theme: Theme }) {
  return <Icon name={DRAWING[theme]} size="bar" />
}
