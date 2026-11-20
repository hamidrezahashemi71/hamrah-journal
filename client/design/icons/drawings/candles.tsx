import type { IconDrawing } from '../frames.ts'

/** Two candles, one up and one down: «طلوع», his chart's colours (THEME-1, D-1023). */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <rect x="5" y="6" width="4" height="9" rx="1" />
    <rect x="15" y="10" width="4" height="8" rx="1" />
    <path d="M7 3v3M7 15v5M17 6v4M17 18v3" />
  </>,
}
