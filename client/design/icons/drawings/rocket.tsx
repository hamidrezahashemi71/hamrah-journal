import type { IconDrawing } from '../frames.ts'

/** «متاتریدر», the plan's send (UX-11A2 item 7, his words: "a rocket beside it") — upright, so the same in both directions. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M12 2.5c2.8 2.3 4.2 5.5 4.2 9.3v4.7H7.8v-4.7c0-3.8 1.4-7 4.2-9.3Z" />
    <circle cx="12" cy="9.5" r="1.6" />
    <path d="M7.8 12.5 5 15.5v3.5l2.8-2.5M16.2 12.5l2.8 3v3.5l-2.8-2.5" />
    <path d="M10.2 19.5 12 21.8l1.8-2.3" />
  </>,
}
