import { z } from 'zod'

import { SCAN_CONSENT_VERSION_MAX } from '../schemas/scan-account.ts'

/**
 * **The two doors of «پلن از چت», as their routes speak them** (SCAN-2, D-1263) — one press is one door: ON with the version
 * of the line he was shown, and for the folder door the folder that line named; or OFF with nothing. `switch.ts`'s rule: an ON
 * press is refused when either is not what the server holds now, so he never consents to what he was not shown.
 */
const version = z.int().min(1).max(SCAN_CONSENT_VERSION_MAX)
export const DoorPressSchema = z.union([
  z.strictObject({ door: z.literal('pastes'), on: z.literal(true), consent_version: version }),
  /** The folder is the one the GET showed — compared, never stored as sent. */
  z.strictObject({ door: z.literal('files'), on: z.literal(true), consent_version: version, folder: z.string().min(1).max(4096) }),
  z.strictObject({ door: z.enum(['pastes', 'files']), on: z.literal(false) }),
])
export type DoorPressInput = z.infer<typeof DoorPressSchema>
export type DoorId = DoorPressInput['door']

/** Why an ON press was refused (409): another line's version, no folder that may be read, or another folder now. */
export const DOOR_REFUSALS = ['CONSENT_VERSION', 'NO_FOLDER', 'FOLDER'] as const

export interface PlanDoorsView {
  /** His switches, whatever the consents. */
  readonly pastes: boolean
  readonly files: boolean
  readonly paste_consent_version: number | null
  readonly file_consent_version: number | null
  /** Open now: on, under the current line's consent — and the folder's, to the folder as it is now. What the page draws and obeys. */
  readonly enabled: { readonly pastes: boolean; readonly files: boolean }
  /** The account's MetaTrader login — a block that names another is refused; null when it has none. */
  readonly login: string | null
  /** The plan folder as it is named now; null when none may be read. */
  readonly folder: string | null
}
