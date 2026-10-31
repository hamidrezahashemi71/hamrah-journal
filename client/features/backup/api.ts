import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

/**
 * Backup and restore, through the typed client (D-007).
 *
 * **The list exists since 14d** (D-214). It was cut when every backup was a press of the button and
 * restore took the newest. Automatic backups are taken without him looking, so the newest is the copy
 * most likely to hold the mistake; he chooses one by what it holds, and the restore names it.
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

/**
 * **What a press of "Back up now" did** (21C): wrote one, or found the newest already holding exactly
 * this journal.
 *
 * Not an error and not a failure — the honest answer that there was nothing to save. `latest` names the
 * backup that already holds it and when it was taken, so the panel can say *when* rather than only *no*.
 */
export type BackupOutcome =
  | { written: true; result: BackupResult }
  | { written: false; latest: BackupResult & { name: string } }

export interface RestoreResult {
  restored: JournalCounts
  replaced: JournalCounts
  snapshot: string
}

export interface ReadableBackup extends JournalCounts {
  name: string
  created_at: string
  trigger: 'manual' | 'daily' | 'pre-restore'
}

/** A backup whose `journal.json` could not be read. Listed so he knows; never offered for a restore. */
export interface DamagedBackup {
  name: string
  damaged: string
}

export type BackupEntry = ReadableBackup | DamagedBackup

export interface BackupList {
  /** How many the rotation keeps. */
  kept: number
  /** Newest first. */
  backups: BackupEntry[]
  daily: {
    enabled: boolean
    /** Today's automatic backup, when it was due and did not happen. */
    failure: { day: string; at: string; message: string } | null
  }
}

export const isReadable = (entry: BackupEntry): entry is ReadableBackup => !('damaged' in entry)

/** What a restore of the newest would replace: what is in the journal now. */
export async function readBackupState(signal: AbortSignal): Promise<RestorePreview> {
  return unwrap<RestorePreview>(await api.api.backups.$get(undefined, { init: { signal } }))
}

export async function readBackupList(signal: AbortSignal): Promise<BackupList> {
  return unwrap<BackupList>(await api.api.backups.list.$get(undefined, { init: { signal } }))
}

export async function takeBackup(): Promise<BackupOutcome> {
  return announced(unwrap<BackupOutcome>(await api.api.backups.$post()))
}

/** How large the data folder is, and how many deleted cards it keeps (14g §6). */
export interface StorageReadout {
  bytes: number
  deletedCards: number
}

export async function readStorage(signal: AbortSignal): Promise<StorageReadout> {
  return unwrap<StorageReadout>(await api.api.backups.storage.$get(undefined, { init: { signal } }))
}

/** Always by name: the backup put back is the one the dialog described, even if a newer one arrived since. */
export async function restoreBackup(name: string): Promise<RestoreResult> {
  return announced(unwrap<RestoreResult>(await api.api.backups.restore.$post({ query: { name } })))
}
