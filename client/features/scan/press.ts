import { SCAN_CONSENT_VERSION } from '../../../shared/scan/consent.ts'
import type { ScanPressInput, ScanSwitchView } from '../../../shared/scan/switch.ts'
import type { PressAnswer } from './api.ts'

/**
 * **One press of the switch, decided before it is sent** (SCAN-1 commit 5, D-1195). The box shows the journal's own answer,
 * `enabled` — written now: on, under the current line's consent, to the folder as it is now (`server/scan/enabled.ts`, rule
 * 1 and 7 in one place; never re-derived here). So a press of a ticked box turns it off, and a press of an unticked one
 * consents: to the line on this screen (its version, `SCAN_CONSENT_VERSION`) and to **the folder this screen showed** — the
 * server refuses the press when either is not what it holds now, so he never consents to a folder he was not shown.
 */
export function pressFor(view: ScanSwitchView): ScanPressInput | null {
  if (view.enabled) return { writes: false }
  if (view.folder === null) return null // nothing to consent to: no folder may be written to
  return { writes: true, consent_version: SCAN_CONSENT_VERSION, folder: view.folder }
}

/** What is said under the switch after a refused press — the same sentence as the state with no folder, for NO_FOLDER. */
export type Said = 'FOLDER' | 'NO_FOLDER'

export interface AfterPress {
  /** The switch as the press left it — or null: read it again, never keep what was pressed. */
  readonly view: ScanSwitchView | null
  readonly said: Said | null
  /** The approved save error, as a toast: a line on this screen older than the journal's (a reload shows the new one). */
  readonly failed: boolean
}

const REFUSED: Readonly<Record<Exclude<PressAnswer, { state: 'stored' }>['refused'], AfterPress>> = {
  FOLDER: { view: null, said: 'FOLDER', failed: false },
  NO_FOLDER: { view: null, said: 'NO_FOLDER', failed: false },
  CONSENT_VERSION: { view: null, said: null, failed: true },
}

/**
 * **After the journal answered** — a refusal reads the switch again: a moved folder then draws the box unticked with the new
 * folder in the line, and he presses again having read it.
 */
export function afterPress(answer: PressAnswer): AfterPress {
  return answer.state === 'stored' ? { view: answer.view, said: null, failed: false } : REFUSED[answer.refused]
}
