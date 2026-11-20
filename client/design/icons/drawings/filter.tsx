import type { IconDrawing } from '../frames.ts'

/** A funnel: the day bar's filter (UX-10A item 3) — symmetric, so an RTL page draws it as is. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z" />,
}
