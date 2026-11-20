import type { IconDrawing } from '../frames.ts'

/** A question in a circle: مردد/ترسیده (FIELD-1F). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6" />
    <path d="M12 17h.01" />
  </>,
}
