import type { IconDrawing } from '../frames.ts'

/** A target, two rings and its centre: آرام/متمرکز (FIELD-1F). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="1" />
  </>,
}
