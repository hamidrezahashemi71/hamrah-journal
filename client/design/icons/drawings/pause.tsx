import type { IconDrawing } from '../frames.ts'

/** Two upright bars: «مکث», a pause of the trading day (PAUSE-1, D-1122). Lucide `pause` (lucide-static 0.460.0, unchanged), ISC — `../LUCIDE_LICENSE`. */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <rect x="14" y="4" width="4" height="16" rx="1" />
    <rect x="6" y="4" width="4" height="16" rx="1" />
  </>,
}
