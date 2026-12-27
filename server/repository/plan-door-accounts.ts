import { PlanDoorAccountSchema, type PlanDoorAccount } from '../../shared/schemas/plan-doors.ts'
import type { Db } from '../db/connection.ts'

/**
 * **All SQL for `plan_door_accounts`** (migration 0098, SCAN-2, D-1261) — each account's two switches of «پلن از چت», and the
 * consent each was last switched on under. `scan-accounts.ts`'s rules, for each door on its own:
 *
 * - **An ON press writes its own door's columns alone** (an UPSERT, never `INSERT OR REPLACE`): the other door's switch and
 *   consent stand as they were. The row is parsed before it is written, so a bad consent writes nothing.
 * - **An OFF press writes its switch alone**, and nothing when there is no row: the consent is kept (rule 3), no moment is
 *   named, and a clock stepped back can never refuse it (0088's lesson, D-1119).
 * - **No delete function**: the row goes only with its account (CASCADE). The instant arrives as an argument.
 */
const COLUMNS = 'account_id, pastes, files, paste_consent_version, paste_consented_at, file_consent_version, file_consented_at, file_consented_folder'
const VALUES = COLUMNS.split(', ').map((name) => `@${name}`).join(', ')

const rowOf = (row: unknown): PlanDoorAccount => PlanDoorAccountSchema.parse(row)

/** The account's doors, or null when he never switched one on. */
export function getPlanDoors(db: Db, accountId: string): PlanDoorAccount | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM plan_door_accounts WHERE account_id = ?`).get(accountId)
  return row === undefined ? null : rowOf(row)
}

/** A press of one door's switch: ON with the consent it is given under, or OFF. */
export type DoorPress =
  | { readonly door: 'pastes'; readonly on: true; readonly consent: { readonly version: number; readonly at: string } }
  | { readonly door: 'files'; readonly on: true; readonly consent: { readonly version: number; readonly at: string; readonly folder: string } }
  | { readonly door: 'pastes' | 'files'; readonly on: false }

const NEVER = {
  pastes: 0, files: 0, paste_consent_version: null, paste_consented_at: null, file_consent_version: null, file_consented_at: null, file_consented_folder: null,
} as const

/** **The one writer.** Answers the row as it stands after; null when an OFF press met none. */
export function setDoorSwitch(db: Db, accountId: string, press: DoorPress): PlanDoorAccount | null {
  if (!press.on) {
    db.prepare(press.door === 'pastes' ? 'UPDATE plan_door_accounts SET pastes = 0 WHERE account_id = ?' : 'UPDATE plan_door_accounts SET files = 0 WHERE account_id = ?').run(accountId)
    return getPlanDoors(db, accountId)
  }
  // Each field named, never the consent spread: an object wider than its type would carry another door's columns.
  const { version, at } = press.consent
  if (press.door === 'pastes') {
    const row = PlanDoorAccountSchema.parse({ account_id: accountId, ...NEVER, pastes: 1, paste_consent_version: version, paste_consented_at: at })
    db.prepare(`INSERT INTO plan_door_accounts (${COLUMNS}) VALUES (${VALUES})
                ON CONFLICT (account_id) DO UPDATE SET pastes = excluded.pastes, paste_consent_version = excluded.paste_consent_version,
                  paste_consented_at = excluded.paste_consented_at`).run(row)
  } else {
    const row = PlanDoorAccountSchema.parse({ account_id: accountId, ...NEVER, files: 1, file_consent_version: version, file_consented_at: at, file_consented_folder: press.consent.folder })
    db.prepare(`INSERT INTO plan_door_accounts (${COLUMNS}) VALUES (${VALUES})
                ON CONFLICT (account_id) DO UPDATE SET files = excluded.files, file_consent_version = excluded.file_consent_version,
                  file_consented_at = excluded.file_consented_at, file_consented_folder = excluded.file_consented_folder`).run(row)
  }
  return getPlanDoors(db, accountId)
}

/** Every row as a backup holds it — by account, so two backups of one journal are byte-equal. */
export function listAllPlanDoors(db: Db): PlanDoorAccount[] {
  return db.prepare(`SELECT ${COLUMNS} FROM plan_door_accounts ORDER BY account_id`).all().map(rowOf)
}

/** A row as it was, by a restore — a plain INSERT: the accounts were put back a moment ago with none, so a second is loud. */
export function putBackPlanDoors(db: Db, row: PlanDoorAccount): void {
  db.prepare(`INSERT INTO plan_door_accounts (${COLUMNS}) VALUES (${VALUES})`).run(rowOf(row))
}
