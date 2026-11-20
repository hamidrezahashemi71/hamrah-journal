import type { IconDrawing } from '../frames.ts'

/** «نمایش روی چارت» (UX-10A item 9): a price line over its axes — the same in both directions. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M4 4v16h16" />
    <path d="m7 15 4-4 3 3 5-6" />
  </>,
}
