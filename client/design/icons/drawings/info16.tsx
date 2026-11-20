import type { IconDrawing } from '../frames.ts'

/** An (i) in a circle: a field's hint (UX-6A item 6, D-814). */
export const drawing: IconDrawing = {
  frame: 'line16NoJoin',
  body: <>
    <circle cx="8" cy="8" r="6.5" />
    <path d="M8 7.25v4" />
    <circle cx="8" cy="4.75" r="0.5" fill="currentColor" stroke="none" />
  </>,
}
