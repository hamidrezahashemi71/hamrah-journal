/**
 * **The browser's Document Picture-in-Picture, or nothing** (PIN-1, D-1005) — Chrome and Edge 116+: an always-on-top
 * window whose document this page writes into, so the open plans' numbers stay in sight while MetaTrader has the focus.
 *
 * TypeScript 5.9's DOM library does not describe it, so this is the one narrow shape the panel uses — no `any`.
 *
 * - **Feature-detected, never assumed**: no `documentPictureInPicture`, or one without a `requestWindow` function, and
 *   there is no host — the toolbar draws no button (the brief: "where it is missing the button is not shown").
 * - **Top-level only**: the API refuses a page inside a frame, and the simulator's journal runs framed (SIM-3), so a
 *   framed page has no host either rather than a button that can only fail.
 */
export interface PipOptions {
  readonly width: number
  readonly height: number
}

export interface PipHost {
  requestWindow(options: PipOptions): Promise<Window>
}

/** About 320 px wide, the brief's measure (PIN-1). */
export const PANEL_WIDTH = 320

/**
 * The panel's own height with its switches hidden (PANEL-2, D-1132; `PlanPanel.module.css`): 12 px above and below, the
 * head's 20 and the 8 under it — and each plan's two-line block, 51 px, rounded up with 4 px to spare.
 */
const PANEL_FRAME = 56
const PLAN_BLOCK = 52
/** Up to four plans in one view (his ruling of 2026-11-30); a fifth scrolls inside the window. */
export const PLANS_IN_VIEW = 4

/**
 * **The size asked for at each open, from the open plans' count** (PANEL-2, D-1132; his ruling of 2026-11-30: the window
 * fits its content with the switches hidden, up to four plans, a fifth scrolls). The page cannot fit the window later:
 * `resizeTo` needs a press of his, and the press that opens it is spent by `requestWindow` (the API's rule) — so the
 * count at the open chooses the height, as tall as one to four compact blocks. Chrome may still give the size and the
 * place he left it at (its own memory, kept: never `preferInitialWindowPlacement`, which would forget the place beside
 * MetaTrader). Nothing does more than this (scope-warden: a resize on a later press was cut).
 */
export function panelSizeOf(openPlans: number): PipOptions {
  const shown = Math.min(Math.max(openPlans, 1), PLANS_IN_VIEW)
  return { width: PANEL_WIDTH, height: PANEL_FRAME + PLAN_BLOCK * shown }
}

interface PipView {
  readonly top: unknown
  readonly documentPictureInPicture?: unknown
}

export function pipHostOf(view: PipView): PipHost | null {
  if (view.top !== view) return null
  const host = view.documentPictureInPicture
  if (typeof host !== 'object' || host === null || !('requestWindow' in host)) return null
  return typeof host.requestWindow === 'function' ? (host as PipHost) : null
}

/** This page's host, read once when the module loads: the API is there or it is not, for the life of the page. */
export const PIP_HOST: PipHost | null = typeof window === 'undefined' ? null : pipHostOf(window)
