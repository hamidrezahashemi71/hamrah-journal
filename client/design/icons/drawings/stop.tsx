import type { IconDrawing } from '../frames.ts'

/**
 * A filled square: «پایان روز», the day's stop, which always asks first (PAUSE-1, D-1122 — his "a filled square"). Drawn
 * here: the pack's `square`, an outline, already means "a position closed" and keeps that one meaning.
 */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />,
}
