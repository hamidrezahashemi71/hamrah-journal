import type { ReactNode } from 'react'

/**
 * **An icon's frame — the `<svg>` attributes its drawing is made for** (ICON-1, D-1049). Data, not a rule applied to
 * every icon: the move into the pack changed no drawing, so each icon keeps the box, stroke and joins it was drawn with.
 *
 * - `line24` — **the standard**: a 24-unit grid, a 2-unit stroke, round caps and joins. Every new icon is drawn on it.
 * - `line24NoJoin` — the same without round joins (the position feed's, the sessions' and the waiting list's rails).
 * - `line16` / `line16Thin` — a 16-unit grid at 1.5 / 1.3 (the copy sheets, the tick, the bang; the paste board).
 * - `line16NoJoin` — the 16-unit (i) of `InfoHint`.
 * - `bare16` — a 16-unit box whose stroke sits on its path (Settings' category icons, the day's bin).
 *
 * The 16-unit frames are the older drawings', listed in UI_DESIGN_SYSTEM §3 «Icon» for his ruling and left as they are.
 */
export const FRAMES = {
  line24: { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round', strokeLinejoin: 'round' },
  line24NoJoin: { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '2', strokeLinecap: 'round' },
  line16: { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round', focusable: 'false' },
  line16Thin: { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: '1.3', strokeLinecap: 'round', strokeLinejoin: 'round', focusable: 'false' },
  line16NoJoin: { viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round' },
  bare16: { viewBox: '0 0 16 16', focusable: 'false' },
} as const

export type FrameName = keyof typeof FRAMES

/**
 * One icon: its frame and what is drawn in it. `mirrors` — it points along the line of text, so an RTL page draws it
 * turned over (only `back` today; UI_DESIGN_SYSTEM §3 «Icon»'s mirror rule).
 */
export interface IconDrawing {
  readonly frame: FrameName
  readonly body: ReactNode
  readonly mirrors?: true
}
