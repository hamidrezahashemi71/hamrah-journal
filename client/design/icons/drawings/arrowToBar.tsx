import type { IconDrawing } from '../frames.ts'

/** An arrow into a bar: a position opened (FIELD-1G). Points right in both directions — listed for his ruling. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M4 12h12" />
    <path d="M12 8l4 4-4 4" />
    <path d="M20 5v14" />
  </>,
}
