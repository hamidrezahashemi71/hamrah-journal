import type { IconDrawing } from '../frames.ts'

/** «بارگذاری دوباره» in every toolbar (WRAP-1 item 5): an arrow turning back on itself. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <path d="M20 4v5h-5" />
  </>,
}
