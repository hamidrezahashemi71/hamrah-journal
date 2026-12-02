import type { IconDrawing } from '../frames.ts'

/**
 * A triangle pointing on: «ادامه», the pause ended now (PAUSE-1, D-1122). Lucide `play` (lucide-static 0.460.0 — its polygon
 * `6 3 20 12 6 21 6 3`, the same points written as a path, the pack's elements), ISC — `../LUCIDE_LICENSE`. A media mark, drawn
 * the same in both directions (it points along time, not along the line of text).
 */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <path d="M6 3 20 12 6 21Z" />,
}
