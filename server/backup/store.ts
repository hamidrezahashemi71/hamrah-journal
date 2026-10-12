import fs from 'node:fs'
import path from 'node:path'

import { BackupSchema, type Backup } from '../../shared/schemas/backup.ts'
import { asCardsAreNow } from './older-backup.ts'
import { resolveMediaPath } from '../media/storage.ts'
import { BackupRefused } from './refusal.ts'

/**
 * Where backups live on disk, and the only code that writes or reads one.
 *
 * A backup is a **folder**, not a file:
 *
 *   data/backups/backup-20260912T113000Z/
 *   ├── journal.json          the rows
 *   └── media/2026/09/…       every file those rows point at
 *
 * `data/backups/` sits **inside** the data root on purpose. D-004 already promises that a backup
 * is a folder copy, and keeping these here means copying `data/` to a USB stick carries the
 * backups with it. It also sets the honest limit, which the UI states rather than implies: this
 * protects against a mistake *in the app*, not against losing the drive.
 *
 * No zip. Node 22 has no archiver built in, and a dependency needs a line in ARCHITECTURE.md
 * saying what it replaced — for a local app on one machine, a directory is the same thing with
 * one fewer moving part and the useful property that a person can open it in Explorer and see
 * their screenshots.
 */

const JOURNAL_FILE = 'journal.json'
const MEDIA_DIRNAME = 'media'

/**
 * How many backups are kept.
 *
 * `scope-warden` ruled for a single overwriting slot, on the grounds that SPEC.md §2 says
 * "backup and restore" and not "backup history". Overruled by the owner on a data-loss ground
 * the ruling identified but did not weigh: with one slot, pressing "Back up now" *after* noticing
 * a mistake destroys the last good backup, and CLAUDE.md priority 2 is that data is never lost.
 * Three is the smallest number that survives one such mistake with room to spare.
 *
 * **Seven since 14d, because a backup is now taken without a person deciding when** (`daily.ts`).
 * Three survived a mistaken press only because someone chose the moment to press. Automatic
 * backups remove that person: a mistake he does not notice for three writing days would be in all
 * three, the last good copy pruned, and nothing would have failed to say so. Seven is a week of
 * writing days — the window in which he would actually notice something wrong in his own journal.
 * The cost is disk: every backup copies every screenshot in full (ARCHITECTURE.md D-213 has the
 * measurement, and names hardlinks as the answer if it ever matters).
 *
 * **The cut that stood beside this one is reversed in 14d** — it said: no listing endpoint, no
 * picker, no `:id` parameter; restore always takes the newest. That was right for three backups a
 * person took. It is wrong for backups taken without him looking, because then the newest is the
 * copy most likely to hold the mistake, and the one he needs is two days back. Overruled by the
 * owner on that ground (D-214); `catalog.ts` lists them, `findBackup` picks one by name.
 */
export const BACKUPS_KEPT = 7

const NAME_PREFIX = 'backup-'

/**
 * `backup-20260912T113000Z` — the UTC instant, so the name sorts lexicographically **and**
 * chronologically with no parsing and no ambiguity.
 *
 * UTC here is not a D-041 violation. That rule is about *displaying* a time: a card written at
 * 23:30 in Tehran must read 23:30, so its clock digits are taken off the string rather than
 * re-rendered through `Date`. This is the opposite job — ordering two instants — which is
 * exactly what a UTC conversion is for. The local instant with its offset is kept verbatim inside
 * `journal.json`, and that is the one the UI shows.
 */
export function backupFolderName(at: Date): string {
  return `${NAME_PREFIX}${at.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}`
}

export interface StoredBackup {
  /** Absolute path to the folder. */
  directory: string
  /** The folder's own name, which is also its sort key. */
  name: string
}

/** Every backup present, newest first. */
export function listBackups(backupsRoot: string): StoredBackup[] {
  if (!fs.existsSync(backupsRoot)) return []

  return fs
    .readdirSync(backupsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith(NAME_PREFIX))
    .map((entry) => ({ name: entry.name, directory: path.join(backupsRoot, entry.name) }))
    .sort((a, b) => b.name.localeCompare(a.name))
}

/** The newest one, or null when nothing has been backed up yet. */
export function newestBackup(backupsRoot: string): StoredBackup | null {
  return listBackups(backupsRoot)[0] ?? null
}

/**
 * The backup with exactly this folder name, or null.
 *
 * **Looked up in the listing, never joined onto a path.** The name arrives from the client, so it is
 * compared against what `listBackups` found rather than handed to `path.join`: `..\\hamrah.db`,
 * `_pre-restore`, or a `.tmp-` folder is simply not in the list. There is then no string a request
 * could send that reaches a folder this function did not already enumerate.
 */
export function findBackup(backupsRoot: string, name: string): StoredBackup | null {
  return listBackups(backupsRoot).find((backup) => backup.name === name) ?? null
}

/**
 * Write a backup, atomically.
 *
 * Everything is assembled in a temp directory **beside** the destination and renamed into place
 * only once it is complete — the same shape as `writeMediaFile`, for the same reason and one
 * more. A rename within a filesystem is atomic, so a crash or a full disk part way through leaves
 * a `.tmp-…` folder to sweep rather than a half-written backup sitting where a good one used to
 * be. That failure would be the worst one this feature has: a backup that exists, looks recent,
 * and is missing the screenshots.
 *
 * Beside the destination, not in `%TEMP%`: a rename across devices is not a rename at all — Node
 * falls back to a copy — and `data/` may well be on a different drive.
 *
 * `mediaPaths` is passed in rather than read off `backup.card_images` so that the caller's list —
 * the one `mediaPathsOf` builds and the validator re-uses — is the single source of what a backup
 * contains.
 */
export function writeBackup(
  backupsRoot: string,
  mediaRoot: string,
  backup: Backup,
  mediaPaths: readonly string[],
  at: Date,
): StoredBackup {
  fs.mkdirSync(backupsRoot, { recursive: true })

  const destination = path.join(backupsRoot, backupFolderName(at))
  const temporary = path.join(backupsRoot, `.tmp-${crypto.randomUUID()}`)

  try {
    fs.mkdirSync(temporary, { recursive: true })
    fs.writeFileSync(path.join(temporary, JOURNAL_FILE), `${JSON.stringify(backup, null, 2)}\n`)

    for (const relativePath of mediaPaths) {
      // Both ends through `resolveMediaPath`, which is the gate that already exists for exactly
      // this — a stored path about to touch the filesystem. `MediaPathSchema` has vetted the
      // string's shape; this is the second gate storage.ts describes, and reusing it rather than
      // writing a backup-flavoured copy is what keeps there being one answer to "is this path
      // allowed to be here".
      const source = resolveMediaPath(mediaRoot, relativePath)
      const target = resolveMediaPath(path.join(temporary, MEDIA_DIRNAME), relativePath)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      // Not `force: false` — a row whose file is already missing from disk is a damaged journal,
      // and copying around it would put that damage in the backup silently. Let it throw.
      fs.copyFileSync(source, target)
    }

    // The destination can already exist only if two backups were taken inside the same second.
    // Replacing it is right: they hold the same journal.
    fs.rmSync(destination, { recursive: true, force: true })
    fs.renameSync(temporary, destination)
  } catch (cause: unknown) {
    fs.rmSync(temporary, { recursive: true, force: true })
    throw cause
  }

  // The backup exists from here on. A folder that cannot be removed yet — Explorer open inside it,
  // a virus scan — is swept by the next prune; it must not turn a good backup into a reported failure.
  try {
    prune(backupsRoot)
  } catch (cause: unknown) {
    console.error(`backup written; older backups not yet removed: ${cause instanceof Error ? cause.message : String(cause)}`)
  }
  return { name: path.basename(destination), directory: destination }
}

/**
 * Drop everything past the newest `BACKUPS_KEPT`.
 *
 * After the rename, never before: pruning first would mean a failed backup had already destroyed
 * an old one to make room for something that never arrived. Leftover `.tmp-…` folders from a
 * crashed write go too — they are not backups, they are debris, and they are skipped by
 * `listBackups` so they would otherwise accumulate unseen.
 */
function prune(backupsRoot: string): void {
  for (const stale of listBackups(backupsRoot).slice(BACKUPS_KEPT)) {
    fs.rmSync(stale.directory, { recursive: true, force: true, maxRetries: 3 })
  }

  for (const entry of fs.readdirSync(backupsRoot, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith('.tmp-')) {
      fs.rmSync(path.join(backupsRoot, entry.name), { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

/**
 * Read and validate a backup's `journal.json`.
 *
 * Parsed through `BackupSchema`, which is assembled from the same row schemas the repositories
 * parse with (D-019). A hand-edited, truncated or older-format file is refused here, in one
 * place, before any caller can act on half of it.
 */
export function readBackupJournal(backup: StoredBackup): Backup {
  const file = path.join(backup.directory, JOURNAL_FILE)
  if (!fs.existsSync(file)) {
    throw new BackupRefused(`${backup.name} has no ${JOURNAL_FILE} — it is not a usable backup`)
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    throw new BackupRefused(`${backup.name}'s ${JOURNAL_FILE} is not valid JSON — it is damaged`)
  }

  // A file from before 0029 carries each AI's name on its cards; they become sources first, then the file is judged.
  return BackupSchema.parse(asCardsAreNow(parsed))
}

/**
 * Where a backup keeps the file for a given stored media path.
 *
 * Through the same gate as everything else: the paths in a backup's `journal.json` came off
 * disk, and a restore is the one moment this app reads row data it did not itself write.
 */
export function backupMediaPath(backup: StoredBackup, relativePath: string): string {
  return resolveMediaPath(path.join(backup.directory, MEDIA_DIRNAME), relativePath)
}
