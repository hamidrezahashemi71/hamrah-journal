import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * Backup and restore, through the typed client (D-007).
 *
 * Three calls, matching the three routes. There is deliberately no "list backups" — restore
 * always takes the newest, and a picker would be a backup manager, which is a different feature
 * from a backup (`scope-warden`).
 */

export interface JournalCounts {
  accounts: number
  cards: number
  images: number
}

export interface RestorePreview {
  backup: ({ name: string; created_at: string } & JournalCounts) | null
  journal: JournalCounts
}

export interface BackupResult extends JournalCounts {
  created_at: string
}

export interface RestoreResult {
  restored: JournalCounts
  replaced: JournalCounts
  snapshot: string
}

/** What a restore would do: what is in the newest backup, and what is in the journal now. */
export async function readBackupState(signal: AbortSignal): Promise<RestorePreview> {
  return unwrap<RestorePreview>(await api.api.backups.$get(undefined, { init: { signal } }))
}

export async function takeBackup(): Promise<BackupResult> {
  return unwrap<BackupResult>(await api.api.backups.$post())
}

export async function restoreNewestBackup(): Promise<RestoreResult> {
  return unwrap<RestoreResult>(await api.api.backups.restore.$post())
}
