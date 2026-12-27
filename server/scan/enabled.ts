import path from 'node:path'

import { manifest } from '../../shared/modules/areas/scan.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { SCAN_CONSENT_VERSION } from '../../shared/scan/consent.ts'
import { FILE_CONSENT_VERSION, PASTE_CONSENT_VERSION } from '../../shared/scan/door-consent.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { getPlanDoors } from '../repository/plan-door-accounts.ts'
import { getScanAccount } from '../repository/scan-accounts.ts'

/**
 * **Whether the snapshot is written for an account — rule 1 in one place** (SCAN-1 commit 4, D-1194; the modules spec §3
 * rules 1 and 7): the entitlement (none is asked yet — the licence is phase 4) ∧ his switch on ∧ the consent he gave was to
 * the CURRENT line (`SCAN_CONSENT_VERSION`) ∧ to the folder the snapshot would be written to NOW. A changed line, or an
 * export root that moved, reads as off until he presses again. Every read and write of the module asks it, and the listener
 * asks it again, synchronously, right before each rename.
 *
 * `folderNow`: the folder as it is named now (`scanFolderOf`), or null when it is refused — then nothing is enabled.
 */
export function scanEnabledFor(db: Db, accountId: string, folderNow: string | null): boolean {
  if (manifest.entitlement !== null) return false // a module sold on its own: refused until the licence reads it (phase 4)
  const row = getScanAccount(db, accountId)
  return row !== null && row.writes === 1 && row.consent_version === SCAN_CONSENT_VERSION && folderNow !== null && sameFolder(row.consented_folder, folderNow)
}

/**
 * **Whether «چسباندن پلن» is open for an account** (SCAN-2, D-1263; the plan's §5.1) — rule 1 for each door on its own: the
 * entitlement ∧ its switch ∧ its consent at the CURRENT version of its line. Never an archived account nor the practice one.
 */
export function pasteEnabledFor(db: Db, accountId: string): boolean {
  const row = doorsOf(db, accountId)
  return row !== null && row.pastes === 1 && row.paste_consent_version === PASTE_CONSENT_VERSION
}

/** **Whether «پوشهٔ پلن آماده» is open for an account** — as the paste's, and to the folder its line named: another reads as off. */
export function fileDoorEnabledFor(db: Db, accountId: string, folderNow: string | null): boolean {
  const row = doorsOf(db, accountId)
  return row !== null && row.files === 1 && row.file_consent_version === FILE_CONSENT_VERSION && row.file_consented_folder !== null
    && folderNow !== null && sameFolder(row.file_consented_folder, folderNow)
}

/** The doors of an account that may have one open — null for any other. */
function doorsOf(db: Db, accountId: string): ReturnType<typeof getPlanDoors> {
  if (manifest.entitlement !== null) return null // as above: refused until the licence reads it (phase 4)
  const account = getAccount(db, accountId)
  return account === null || account.archived_at !== null || account.account_type === 'SIM' ? null : getPlanDoors(db, accountId)
}

/** Two names of one folder — resolved, and case-blind where the file system is (Windows). */
export function sameFolder(one: string, other: string, platform: NodeJS.Platform = process.platform): boolean {
  const [a, b] = [path.resolve(one), path.resolve(other)]
  return platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
}

/**
 * **The account a login's snapshot belongs to, if it may still have one** — live (not archived), bound to that login, and
 * not the simulator's practice account (nothing of the simulator is written, §6). Null otherwise: an archived, deleted or
 * unbound account's file is ended `OTHER_LOGIN`.
 */
export function writableAccount(db: Db, accountId: string, login: number): Account | null {
  const account = getAccount(db, accountId)
  if (account === null || account.archived_at !== null || account.account_type === 'SIM' || account.mt5_account_number !== login) return null
  return account
}
