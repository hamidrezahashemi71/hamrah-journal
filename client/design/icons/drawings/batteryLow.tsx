import type { IconDrawing } from '../frames.ts'

/** A battery nearly empty: خسته (FIELD-1F). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <rect x="3" y="8" width="16" height="9" rx="2" />
    <path d="M21 11v3" />
    <path d="M6 11v3" />
  </>,
}
