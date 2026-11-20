import type { IconDrawing } from '../frames.ts'

/** A triangle with a bang: the day's mistakes box's rail (SMB7-A). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M12 3 2 21h20L12 3Z" />
    <path d="M12 10v5" />
    <path d="M12 18h.01" />
  </>,
}
