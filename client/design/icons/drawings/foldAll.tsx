import type { IconDrawing } from '../frames.ts'

/** Two chevrons closing on a line: fold every card (UX-10A item 3). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="m7 3 5 5 5-5M7 21l5-5 5 5" />
    <path d="M4 12h16" />
  </>,
}
