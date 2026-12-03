import type { ReadableStorage } from '../../app/language.ts'

/**
 * **«پنل پلن‌ها»'s chart switches, put away — and remembered** (PANEL-2, his ruling of 2026-11-30 13:59, Q2 = A; D-1132).
 * The switches of every plan's lines are hidden by default behind one chart icon in the panel's head; pressed, they show
 * under every plan, as before. The choice is this browser's, as the day's density is (`cards/fold/density.ts`): one key,
 * written while shown and taken away when hidden. Storage that throws — a private window, blocked site data — reads as
 * hidden, never an error (scope-warden: one key, one reader, no store of panel preferences).
 */
export const PANEL_LINES_STORAGE_KEY = 'hamrah.panelLines'

/** Just enough of `Storage` to write one key or take it away. Structural, so the test needs no DOM. */
export interface PanelLinesStorage {
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export function readPanelLines(storage: () => ReadableStorage): boolean {
  try {
    return storage().getItem(PANEL_LINES_STORAGE_KEY) === 'shown'
  } catch {
    return false
  }
}

/** False when the browser refused it — the switches still show or hide, the choice is just not remembered. */
export function writePanelLines(storage: () => PanelLinesStorage, shown: boolean): boolean {
  try {
    if (shown) storage().setItem(PANEL_LINES_STORAGE_KEY, 'shown')
    else storage().removeItem(PANEL_LINES_STORAGE_KEY)
    return true
  } catch {
    return false
  }
}
