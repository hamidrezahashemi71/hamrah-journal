import type { IconDrawing } from '../frames.ts'

/** Two turning arrows: sync the day, re-check the structure (UX-10A item 3). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3" />
    <path d="M18 3v4h-4M6 21v-4h4" />
  </>,
}
