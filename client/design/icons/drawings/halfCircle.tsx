import type { IconDrawing } from '../frames.ts'

/** A circle half filled: part of a position closed (FIELD-1G). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <circle cx="12" cy="12" r="8" />
    <path d="M12 4v16" />
    <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
  </>,
}
