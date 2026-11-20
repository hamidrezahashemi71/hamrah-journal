import type { IconDrawing } from '../frames.ts'

/** Two sheets on the 16-unit grid: copy a card (UX-4), copy a figure. */
export const drawing: IconDrawing = {
  frame: 'line16',
  body: <>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5" />
  </>,
}
