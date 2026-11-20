import type { IconDrawing } from '../frames.ts'

/** An eye: show a secret (D-846). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </>,
}
