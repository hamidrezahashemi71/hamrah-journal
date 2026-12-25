import type { IconDrawing } from '../frames.ts'

/** A grid of days: «نقشهٔ عملکرد» (HEATMAP-1, D-1233). Drawn here to the pack's standard, as `compact` is. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
  </>,
}
