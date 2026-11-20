import { useDirection } from '@radix-ui/react-direction'

import { FRAMES } from './frames.ts'
import { ICONS, type IconName } from './registry.ts'
import { ICON_SIZES, type IconSize } from './sizes.ts'

/** What a caller may still say on the `<svg>` itself: a spec's marker (`data-mood-icon`, `data-feed-icon`, …). */
type DataAttributes = { readonly [key: `data-${string}`]: string | undefined }

interface IconProps extends DataAttributes {
  name: IconName
  size: IconSize
  /** The caller's own class — a tone, or the size of a `css` icon. */
  className?: string | undefined
  /** Given only where the icon IS the name (none today); otherwise it is `aria-hidden` and its control is named. */
  label?: string
}

/**
 * **Every icon of the app, drawn one way** (ICON-1, D-1049): the pack's drawing in its own frame, at a size of the
 * scale, stroked in `currentColor` so it follows the text around it in every theme. Decorative unless given a `label`:
 * a glyph never names its control (`IconButton`'s `label` does). One that points along the line is turned over on a
 * right-to-left page (`mirrors`).
 */
export function Icon({ name, size, className, label, ...data }: IconProps) {
  const drawing = ICONS[name]
  const rtl = useDirection() === 'rtl'
  const px = ICON_SIZES[size]
  const box = px === null ? {} : { width: String(px), height: String(px) }
  const named = label === undefined ? { 'aria-hidden': 'true' as const } : { role: 'img', 'aria-label': label }
  return (
    <svg className={className} {...FRAMES[drawing.frame]} {...box} {...named} {...data}>
      {drawing.mirrors === true && rtl ? <g transform="matrix(-1 0 0 1 24 0)">{drawing.body}</g> : drawing.body}
    </svg>
  )
}
