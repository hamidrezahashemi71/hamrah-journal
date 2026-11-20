import type { IconDrawing } from '../frames.ts'

/** A bin on the 16-unit grid, its stroke on the path: delete the day's cards. */
export const drawing: IconDrawing = {
  frame: 'bare16',
  body: <path d="M6 2h4M3 4h10M4.5 4l.7 9.2a1 1 0 0 0 1 .8h3.6a1 1 0 0 0 1-.8L11.5 4M6.8 6.5v5M9.2 6.5v5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />,
}
