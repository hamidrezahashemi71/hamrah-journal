import { z } from 'zod'

import { IdSchema, UtcStampSchema } from './primitives.ts'
import { SCAN_CONSENT_VERSION_MAX, ScanAccountSchema } from './scan-account.ts'

/**
 * **One account's two doors of «پلن از چت», each with the consent it was last switched on under** (`plan_door_accounts`,
 * migration 0098, SCAN-2, D-1261) — the paste and the plan folder. The schema is core even for a module (the modules spec §3
 * rule 4); `scan-account.ts`'s shape twice over.
 *
 * **Every CHECK of 0098's first table, mirrored** (D-087): a switch is 0 or 1; a version 1 to 1,000,000; a press 0088's
 * stamp; the folder 0093's own rule, from the one place it is written; a consent whole or absent; a door on only with one.
 */
const Switch = z.union([z.literal(0), z.literal(1)])
const Version = z.int().min(1).max(SCAN_CONSENT_VERSION_MAX)

/** The two switches alone — the settings a person has here; what follows them in the row is the record of an ON press. */
export const PlanDoorSwitchesSchema = z.strictObject({ pastes: Switch, files: Switch })

export const PlanDoorAccountSchema = PlanDoorSwitchesSchema.extend({
  account_id: IdSchema,
  paste_consent_version: Version.nullable(),
  paste_consented_at: UtcStampSchema.nullable(),
  file_consent_version: Version.nullable(),
  file_consented_at: UtcStampSchema.nullable(),
  /** The folder the folder door's line named — part of what he consented to: another folder reads nothing until he presses again. */
  file_consented_folder: ScanAccountSchema.shape.consented_folder.nullable(),
}).superRefine((row, ctx) => {
  const say = (path: string, message: string): void => { ctx.addIssue({ code: 'custom', path: [path], message }) }
  if ((row.paste_consent_version === null) !== (row.paste_consented_at === null)) say('paste_consented_at', 'a consent is whole: its version and its press')
  const file = [row.file_consent_version, row.file_consented_at, row.file_consented_folder].filter((one) => one === null).length
  if (file !== 0 && file !== 3) say('file_consented_at', 'a consent is whole: its version, its press and its folder')
  if (row.pastes === 1 && row.paste_consent_version === null) say('pastes', 'the paste is on only under a consent')
  if (row.files === 1 && row.file_consent_version === null) say('files', 'the folder is on only under a consent')
})
export type PlanDoorAccount = z.infer<typeof PlanDoorAccountSchema>
