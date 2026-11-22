import type { IconDrawing } from '../frames.ts'

/**
 * A database turning back on itself: «پشتیبان» in the sidebar's tools (UX-11 item 24; his answer, 2026-11-22 — Settings'
 * own «پشتیبان» category keeps `box16`). Lucide `database-backup`, ISC — `../LUCIDE_LICENSE`.
 */
export const drawing: IconDrawing = {
  frame: 'line24',
  body: <>
    <ellipse cx="12" cy="5" rx="9" ry="3" />
    <path d="M3 12a9 3 0 0 0 5 2.69" />
    <path d="M21 9.3V5" />
    <path d="M3 5v14a9 3 0 0 0 6.47 2.88" />
    <path d="M12 12v4h4" />
    <path d="M13 20a5 5 0 0 0 9-3 4.5 4.5 0 0 0-4.5-4.5c-1.33 0-2.54.54-3.41 1.41L12 16" />
  </>,
}
