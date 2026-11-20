import type { IconDrawing } from '../frames.ts'

/** «بازگشت» (UX-10A item 5): an arrow to the start edge — drawn for a left-to-right page, turned over on an RTL one. */
export const drawing: IconDrawing = {
  frame: 'line24',
  mirrors: true,
  body: <path d="M19 12H5M11 6l-6 6 6 6" />,
}
