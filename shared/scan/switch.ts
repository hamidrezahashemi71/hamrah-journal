import { z } from 'zod'

import { SCAN_CONSENT_VERSION_MAX } from '../schemas/scan-account.ts'

/**
 * **The switch of «تصویر بازار», as the routes speak it** (SCAN-1 commit 4, D-1194; the plan's §10 with the reviewer's
 * MINOR 3) — the page reads what is on and to which folder, and presses ON with the line's version AND the folder it was
 * shown, or OFF with nothing. An ON press is refused when either is not what the server holds NOW, so he never consents to
 * a folder he was not shown.
 */
export const ScanPressSchema = z.discriminatedUnion('writes', [
  z.strictObject({
    writes: z.literal(true),
    consent_version: z.int().min(1).max(SCAN_CONSENT_VERSION_MAX),
    /** The folder the GET showed — compared, never stored as sent. */
    folder: z.string().min(1).max(4096),
  }),
  z.strictObject({ writes: z.literal(false) }),
])
export type ScanPressInput = z.infer<typeof ScanPressSchema>

/** Why an ON press was refused (409): another line's version, no folder a snapshot may be written to, or another folder now. */
export const SCAN_REFUSALS = ['CONSENT_VERSION', 'NO_FOLDER', 'FOLDER'] as const

export interface ScanSwitchView {
  /**
   * Written now: on, under the current line's consent, to the folder as it is now (`scanEnabledFor`) — for a live account
   * bound to a login, in his journal (never an archived account's, the simulator's, or one bound to no login).
   */
  readonly enabled: boolean
  /** His switch, whatever the consent. */
  readonly writes: boolean
  readonly consent_version: number | null
  readonly consented_at: string | null
  readonly consented_folder: string | null
  /** The line's version the page must show and press with. */
  readonly current_version: number
  /** The folder a snapshot would be written to now; null when none may be (refused, or not a folder the row can hold). */
  readonly folder: string | null
}
