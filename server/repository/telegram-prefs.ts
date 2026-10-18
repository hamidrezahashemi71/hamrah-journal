import {
  DEFAULT_TELEGRAM_PREFS,
  TelegramPrefsRowSchema,
  type TelegramPrefs,
  type TelegramPrefsInput,
  type TelegramPrefsRow,
} from '../../shared/schemas/telegram-prefs.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `telegram_prefs` (migration 0035, FIELD-1C, D-584): one row, or none — which reads as his defaults
 * (nothing muted, 30 minutes). A rule id the list no longer has fails the parse loudly rather than being dropped.
 */

interface Raw { readonly id: number; readonly muted_rules: string; readonly repeat_minutes: number; readonly updated_at: string }

const rowOf = (raw: Raw): TelegramPrefsRow => TelegramPrefsRowSchema.parse({ ...raw, muted_rules: JSON.parse(raw.muted_rules) as unknown })

function readRow(db: Db): TelegramPrefsRow | null {
  const raw = db.prepare('SELECT id, muted_rules, repeat_minutes, updated_at FROM telegram_prefs WHERE id = 1').get() as Raw | undefined
  return raw === undefined ? null : rowOf(raw)
}

export function getTelegramPrefs(db: Db): TelegramPrefs {
  const row = readRow(db)
  return row === null ? DEFAULT_TELEGRAM_PREFS : { muted_rules: row.muted_rules, repeat_minutes: row.repeat_minutes, updated_at: row.updated_at }
}

export function saveTelegramPrefs(db: Db, prefs: TelegramPrefsInput, at: string): TelegramPrefs {
  putBackTelegramPrefs(db, { id: 1, ...prefs, updated_at: at })
  return getTelegramPrefs(db)
}

/** For a backup: the row, or nothing when he never saved one. */
export function listAllTelegramPrefs(db: Db): TelegramPrefsRow[] {
  const row = readRow(db)
  return row === null ? [] : [row]
}

/** A restore of a file that holds no row: his defaults again. */
export function clearTelegramPrefs(db: Db): void {
  db.prepare('DELETE FROM telegram_prefs').run()
}

/** An upsert, so a restore and a save are the same write. */
export function putBackTelegramPrefs(db: Db, row: TelegramPrefsRow): void {
  const parsed = TelegramPrefsRowSchema.parse(row)
  db.prepare(
    `INSERT INTO telegram_prefs (id, muted_rules, repeat_minutes, updated_at) VALUES (1, @muted_rules, @repeat_minutes, @updated_at)
     ON CONFLICT (id) DO UPDATE SET muted_rules = excluded.muted_rules, repeat_minutes = excluded.repeat_minutes, updated_at = excluded.updated_at`,
  ).run({ muted_rules: JSON.stringify(parsed.muted_rules), repeat_minutes: parsed.repeat_minutes, updated_at: parsed.updated_at })
}
