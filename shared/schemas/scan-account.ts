import { z } from 'zod'

import { IdSchema, UtcStampSchema } from './primitives.ts'

/**
 * **One account's switch of «تصویر بازار», with the consent it was last turned on under** (`scan_accounts`, migration 0093,
 * SCAN-1, D-1192) — the `scan` module's one table; the schema is core even for a module (the modules spec §3 rule 4).
 *
 * **Every CHECK of 0093, mirrored**, so a damaged backup is refused before a restore copies a single image (D-087):
 * - `scan_writes_is_a_switch`: 0 or 1;
 * - `scan_consent_version_is_a_version`: 1 to 1,000,000 — within the code's safe integers, so the table never holds a row
 *   its own backup refuses;
 * - `scan_consented_at_is_utc`: 0088's form (`UtcStampSchema`);
 * - `scan_consented_folder_is_a_path`: 3 to 1024 characters as SQLite's `length` counts them — code points, never UTF-16
 *   units (the `u` flag) — and no C0 control (U+0000–U+001F), the characters Windows refuses in any name.
 * Stricter than the table in two ways: the account's id is a uuid (not only 36 characters), as every id of the journal; and
 * no lone surrogate, which the driver would store as U+FFFD — a folder other than the one he consented to.
 */
export const SCAN_CONSENT_VERSION_MAX = 1_000_000

// eslint-disable-next-line no-control-regex -- the rule IS "no C0 control": U+0000–U+001F, as the CHECK's GLOB class and its NUL test
const FOLDER = /^[^\u0000-\u001F\p{Cs}]{3,1024}$/u

export const ScanAccountSchema = z.strictObject({
  account_id: IdSchema,
  /** 1: the snapshot is written for this account; 0: off — the row is kept, its consent with it (rule 3). */
  writes: z.union([z.literal(0), z.literal(1)]),
  /** The version of the switch's line he saw when he last turned it on (rule 7). */
  consent_version: z.int().min(1).max(SCAN_CONSENT_VERSION_MAX),
  /** That press — the last ON press; an OFF press keeps no moment. */
  consented_at: UtcStampSchema,
  /** The folder that line named — part of what he consented to. */
  consented_folder: z.string().regex(FOLDER, 'a folder of 3 to 1024 characters with no control character'),
})
export type ScanAccount = z.infer<typeof ScanAccountSchema>

/** What an ON press writes besides `writes = 1`. An OFF press carries none of it: it writes `writes` alone. */
export type ScanConsent = Pick<ScanAccount, 'consent_version' | 'consented_at' | 'consented_folder'>
