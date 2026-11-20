import type { IconDrawing } from '../frames.ts'

/** A clipboard with a sheet on it: paste a card (UX-4). */
export const drawing: IconDrawing = {
  frame: 'line16Thin',
  body: <>
    <rect x="3.5" y="3" width="9" height="11" rx="1.5" />
    <path d="M6 3V2.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V3M6 8h4M6 10.5h4" />
  </>,
}
