import type { IconDrawing } from '../frames.ts'

/** A level with a tick below it: the stop (FIELD-1G). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M4 9h16" />
    <path d="M12 13v6" />
    <path d="M9 16l3 3 3-3" />
  </>,
}
