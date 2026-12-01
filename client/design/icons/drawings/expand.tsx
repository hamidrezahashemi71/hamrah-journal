import type { IconDrawing } from '../frames.ts'

/** Two corners pulled apart: show it on the whole screen (UX-12 item 4, D-1112). Lucide `maximize-2`, ISC — `../LUCIDE_LICENSE`. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <path d="M15 3h6v6M9 21H3v-6" />
    <path d="M21 3l-7 7M3 21l7-7" />
  </>,
}
