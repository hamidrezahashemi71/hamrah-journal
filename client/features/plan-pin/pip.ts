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

/**
 * **The size asked for, every time** (scope-warden's cut of a stored size): the same request each open, so the browser's
 * own memory of the size and place he left the window at applies — "it remembers its size if the API allows". About
 * 320 px wide, the brief's measure.
 */
export const PANEL_SIZE: PipOptions = { width: 320, height: 420 }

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
