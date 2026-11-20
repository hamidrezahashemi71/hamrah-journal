import type { IconDrawing } from '../frames.ts'

/** The balance tile's eye, figures shown (D-576) — a near-twin of `show` (3.5 where it has 3.6), listed for his ruling. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
    <circle cx="12" cy="12" r="3" />
  </>,
}
