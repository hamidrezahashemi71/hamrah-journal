import type { IconDrawing } from '../frames.ts'

/** A «!» in a circle: beside «یادآورها»' empty line (UX-11 item 26). Lucide `circle-alert`, ISC — `../LUCIDE_LICENSE`. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <circle cx="12" cy="12" r="10" />
    <line x1="12" x2="12" y1="8" y2="12" />
    <line x1="12" x2="12.01" y1="16" y2="16" />
  </>,
}
