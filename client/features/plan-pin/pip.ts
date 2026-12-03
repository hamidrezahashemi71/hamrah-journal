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

/** The tablist CHART-1 places between the head and the plans: 32 px, its 1-px rule, and the 8 under it (measured by the gate). */
const TABS_BAR = 41

/**
 * The size a tab of his levels or of the indicator asks for (D-1133): room for the box and four rows of the list under it.
 * His gate of 2026-12-03 measured «سطوح» at 320 px with two instruments: its box, picker and head take 334 px of the tab, so
 * PIN-1's 420 left the list nothing and the window scrolled by 7 px; 560 leaves it ~130 px.
 */
export const TAB_SIZE: PipOptions = { width: PANEL_WIDTH, height: 560 }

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
 * MetaTrader). Only a tab's press asks again (`tabSizeOf`, CHART-1); the chart icon's press asks nothing (scope-warden's cut).
 */
export function panelSizeOf(openPlans: number, layout: 'plans' | 'tabbed' = 'plans'): PipOptions {
  const shown = Math.min(Math.max(openPlans, 1), PLANS_IN_VIEW)
  return { width: PANEL_WIDTH, height: PANEL_FRAME + PLAN_BLOCK * shown + (layout === 'tabbed' ? TABS_BAR : 0) }
}

/**
 * **The size a tab asks for when he presses it** (CHART-1, D-1133; scope-warden: the press is the one trigger) —
 * «پلن‌ها» the plans' own height, «سطوح» and «اندیکاتور» `TAB_SIZE`. A tab press is a press inside the window, the one
 * moment the API lets the page resize it (`fitWindow`); never on a re-read, a count's change or a timer.
 */
export function tabSizeOf(tab: string, openPlans: number): PipOptions {
  return tab === 'plans' ? panelSizeOf(openPlans, 'tabbed') : TAB_SIZE
}

/** The window the panel is drawn in, as much as a resize needs. */
export type ResizableView = Pick<Window, 'resizeTo' | 'outerWidth' | 'outerHeight' | 'innerHeight'>

/**
 * Ask the window for a content height, its width kept (he may have widened it). Refused — no press of his behind it, or
 * a browser that will not — it stays as it is and the tab scrolls inside: nothing else is tried (scope-warden's cap).
 */
export function fitWindow(view: ResizableView, size: PipOptions): void {
  try {
    view.resizeTo(view.outerWidth, size.height + view.outerHeight - view.innerHeight)
  } catch {
    // The API's NotAllowedError: the size stays his.
  }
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
