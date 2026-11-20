import type { IconDrawing } from '../frames.ts'

/** A bin: delete (UX-6A item 4, D-813). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M4 7h16" />
    <path d="M10 11v6M14 11v6" />
    <path d="M6 7l1 13h10l1-13" />
    <path d="M9 7V4h6v3" />
  </>,
}
