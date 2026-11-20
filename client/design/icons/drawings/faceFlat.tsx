import type { IconDrawing } from '../frames.ts'

/** A face with a flat mouth: بی‌حوصله (FIELD-1F). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <circle cx="12" cy="12" r="9" />
    <path d="M8.5 15h7" />
    <path d="M9 9.5h.01M15 9.5h.01" />
  </>,
}
