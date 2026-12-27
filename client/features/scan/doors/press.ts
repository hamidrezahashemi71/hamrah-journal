import { FILE_CONSENT_VERSION, PASTE_CONSENT_VERSION } from '../../../../shared/scan/door-consent.ts'
import type { DoorId, DoorPressInput, PlanDoorsView } from '../../../../shared/scan/doors.ts'

/**
 * **One press of one door, decided before it is sent** (SCAN-2, D-1263) — `press.ts`'s rule: the box shows the journal's own
 * `enabled`, never re-derived here. A ticked box turns its door off; an unticked one consents to the line on this screen, and
 * the folder's door to the folder this screen showed. Null: there is no folder to consent to.
 */
export function doorPressFor(view: PlanDoorsView, door: DoorId): DoorPressInput | null {
  if (view.enabled[door]) return { door, on: false }
  if (door === 'pastes') return { door, on: true, consent_version: PASTE_CONSENT_VERSION }
  return view.folder === null ? null : { door, on: true, consent_version: FILE_CONSENT_VERSION, folder: view.folder }
}
