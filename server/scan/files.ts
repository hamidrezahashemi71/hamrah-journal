import fs from 'node:fs'
import path from 'node:path'

import { BARS_FILE, FORMAT_FILE, STATE_FILE } from '../../shared/scan/schema.ts'
import { ScanAccountSchema } from '../../shared/schemas/scan-account.ts'
import { realOf, within } from '../db/e2e-root.ts'
import { refuseJournalFolder } from '../export/journal-folder.ts'

/**
 * **The snapshot's folder and its three kinds of file, on disk** (SCAN-1 commit 4, D-1194; the plan's §3.2 H7 and §4.1) —
 * the module's own adapter on the journal's "beside, then renamed" pattern, `fs.promises` throughout so a slow disk never
 * stalls the loop the guard shares.
 *
 * - **The folder is checked on every use**: `<export root>\scan`, its real path inside the export root's real path and
 *   outside every journal's data folder — this one's, the default's and the one his live checkout serves — by
 *   `refuseJournalFolder` on both the path and its real path, so a planted junction is still refused; the folder itself
 *   is never a link. It is made only after those checks pass, and checked again once made.
 * - **Exact names only** — `state_<login>_<SYMBOL>.json`, `bars_<login>_<SYMBOL>.csv`, `FORMAT.md`; any other is refused.
 * - **Only regular files**: a target, or its `.tmp`, that is a link, a junction or a folder — or a file with a second hard
 *   link — is refused, never followed.
 * - **Read under a cap on the OPENED HANDLE**: the handle is checked to be the file just looked at, then at most the cap and
 *   one byte are read from it — never a size taken from a stat and trusted.
 * - **No state file larger than the reader's cap is ever written.**
 * - **Never a delete.** A refused rename leaves the old file, and its `.tmp` is overwritten by the next try.
 */
export const READ_CAP_BYTES = 256 * 1024
/** Where the snapshot is written, and where a program leaves «پلن از چت» its files (SCAN-2, D-1263): two folders, one judge. */
const SNAPSHOT_FOLDER = 'scan'
export const INBOX_FOLDER = 'plan-inbox'
type FolderName = typeof SNAPSHOT_FOLDER | typeof INBOX_FOLDER

export class ScanFolderRefused extends Error {}

/** The folder a snapshot is written to, by its name alone — what the switch's line names and his consent records. */
export function scanFolderOf(exportRoot: string, name: FolderName = SNAPSHOT_FOLDER): string {
  return path.join(path.resolve(exportRoot), name)
}

/**
 * **The folder, judged now** — its path, or a refusal saying why. `journalRoots`: every journal data folder a snapshot is
 * never written into. Reads the disk (real paths), writes nothing. Whatever the disk answers that is not a yes — a name it
 * cannot hold, a folder it cannot read — is a refusal too, never another error.
 */
export function judgeFolder(exportRoot: string, journalRoots: readonly string[], name: FolderName = SNAPSHOT_FOLDER): string {
  try {
    return judged(exportRoot, journalRoots, name)
  } catch (cause: unknown) {
    if (cause instanceof ScanFolderRefused) throw cause
    throw new ScanFolderRefused(cause instanceof Error ? cause.message : 'refused: the folder could not be judged')
  }
}

function judged(exportRoot: string, journalRoots: readonly string[], name: FolderName): string {
  const root = path.resolve(exportRoot)
  const folder = scanFolderOf(root, name)
  const [first, ...rest] = journalRoots
  refuseJournalFolder(folder, first, rest)
  if (!within(realOf(folder), realOf(root))) throw new ScanFolderRefused(`refused: ${folder} is not inside ${root} by its real path`)
  const stat = lstatOrNull(folder)
  if (stat !== null && (stat.isSymbolicLink() || !stat.isDirectory())) throw new ScanFolderRefused(`refused: ${folder} is not a folder of its own`)
  return folder
}

/** The folder as it is now — null when it is refused, or its name is one no consent's row could hold (then not looked for on disk). */
export function folderNowOf(exportRoot: string, journalRoots: readonly string[], name: FolderName = SNAPSHOT_FOLDER): string | null {
  if (!ScanAccountSchema.shape.consented_folder.safeParse(scanFolderOf(exportRoot, name)).success) return null
  try {
    return judgeFolder(exportRoot, journalRoots, name)
  } catch (cause: unknown) {
    if (cause instanceof ScanFolderRefused) return null
    throw cause
  }
}

/** The folder, judged — and made, then judged again, when it does not exist yet. */
export async function readyFolder(exportRoot: string, journalRoots: readonly string[], name: FolderName = SNAPSHOT_FOLDER): Promise<string> {
  const folder = judgeFolder(exportRoot, journalRoots, name)
  if (lstatOrNull(folder) === null) {
    await fs.promises.mkdir(folder, { recursive: true })
    return judgeFolder(exportRoot, journalRoots, name)
  }
  return folder
}

/** One of the folder's three names, or a refusal. */
export function ownName(name: string): string {
  if (STATE_FILE.test(name) || BARS_FILE.test(name) || name === FORMAT_FILE) return name
  throw new ScanFolderRefused(`refused: ${name} is not a file of the snapshot`)
}

function lstatOrNull(file: string): fs.Stats | null {
  try {
    return fs.lstatSync(file)
  } catch (cause: unknown) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw cause
  }
}

/** Absent, or a regular file with no second name — anything else is never opened, written over or followed. */
function plainOrAbsent(file: string): fs.Stats | null {
  const stat = lstatOrNull(file)
  if (stat === null) return null
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink > 1) throw new ScanFolderRefused(`refused: ${path.basename(file)} is not a plain file`)
  return stat
}

/** Whether the file exists as a plain file (false when absent); refuses one that is anything else. */
export function plainFileExists(folder: string, name: string): boolean {
  return plainOrAbsent(path.join(folder, ownName(name))) !== null
}

/**
 * **A file of the folder, read under the cap** — null when it is absent; a refusal when it is not a plain file, is not the
 * file looked at, or is longer than the cap. The cap is applied to what the OPENED handle gives, never to a stat's size.
 */
export async function readCapped(folder: string, name: string): Promise<Buffer | null> {
  const read = await readPlain(folder, ownName(name), READ_CAP_BYTES)
  if (read !== null && read.bytes.length > READ_CAP_BYTES) throw new ScanFolderRefused(`refused: ${name} is larger than ${String(READ_CAP_BYTES)} bytes`)
  return read?.bytes ?? null
}

/** A file's bytes with the size and time the OPENED handle gave before they were read. One byte past the cap: it was longer. */
export interface PlainRead {
  readonly bytes: Buffer
  readonly size_bytes: number
  readonly mtime_ms: number
}

/** The reading itself, for a name its caller has already judged to be one of its folder's (`ownName`, the plan files' own pattern). */
export async function readPlain(folder: string, name: string, cap: number): Promise<PlainRead | null> {
  const file = path.join(folder, name)
  const looked = plainOrAbsent(file)
  if (looked === null) return null
  const handle = await fs.promises.open(file, 'r')
  try {
    const opened = await handle.stat()
    if (!opened.isFile() || opened.ino !== looked.ino || opened.dev !== looked.dev) throw new ScanFolderRefused(`refused: ${name} changed while it was opened`)
    const buffer = Buffer.alloc(cap + 1)
    let length = 0
    while (length <= cap) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length)
      if (bytesRead === 0) break
      length += bytesRead
    }
    return { bytes: buffer.subarray(0, length), size_bytes: opened.size, mtime_ms: Math.trunc(opened.mtimeMs) }
  } finally {
    await handle.close()
  }
}

export type Written = 'written' | 'refused' | 'withheld'

/** For a file whose rename asks nothing more: FORMAT.md, and an ENDED header. */
export const ALWAYS = (): boolean => true

/**
 * **A file of the folder, written whole** — beside as `<name>.tmp`, then renamed over it. `mayRename` is asked
 * synchronously right before the rename (the switch, again — rule 1): `'withheld'` when it says no, and nothing is renamed.
 * `'refused'` when Windows refuses the rename (a reader holds the file — Excel does): the old file stands and the next
 * minute tries again. Either way the `.tmp` stays, to be overwritten by the next try. A state file over the cap is never
 * written (the reader would refuse it).
 */
export async function writeWhole(folder: string, name: string, text: string, mayRename: () => boolean): Promise<Written> {
  const target = path.join(folder, ownName(name))
  const temporary = `${target}.tmp`
  if (STATE_FILE.test(name) && Buffer.byteLength(text, 'utf8') > READ_CAP_BYTES) throw new ScanFolderRefused(`refused: ${name} would be larger than ${String(READ_CAP_BYTES)} bytes`)
  plainOrAbsent(target)
  const handle = await openTemporary(temporary)
  try {
    await handle.writeFile(text, { encoding: 'utf8' })
  } finally {
    await handle.close()
  }
  if (!mayRename()) return 'withheld'
  try {
    await fs.promises.rename(temporary, target)
    return 'written'
  } catch (cause: unknown) {
    const code = (cause as NodeJS.ErrnoException).code
    if (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') return 'refused'
    throw cause
  }
}

/**
 * **The `.tmp`, opened by its handle and never through a name that changed** — made new when absent (`wx`: refused if
 * anything, a link included, took the name meanwhile), else opened as it is and checked to be the very plain file just
 * looked at, with no second name, before it is emptied. A path is never written by name after a check of it (H7).
 */
async function openTemporary(file: string): Promise<fs.promises.FileHandle> {
  const looked = plainOrAbsent(file)
  const handle = await fs.promises.open(file, looked === null ? 'wx' : 'r+')
  try {
    const opened = await handle.stat()
    const same = looked === null || (opened.ino === looked.ino && opened.dev === looked.dev)
    if (!opened.isFile() || opened.nlink !== 1 || !same) throw new ScanFolderRefused(`refused: ${path.basename(file)} is not a plain file`)
    await handle.truncate(0)
    return handle
  } catch (cause: unknown) {
    await handle.close()
    throw cause
  }
}

/** The folder's state files, by name — plain files only; an absent folder holds none. */
export async function listStateFiles(folder: string): Promise<string[]> {
  let entries: fs.Dirent[]
  try {
    entries = await fs.promises.readdir(folder, { withFileTypes: true })
  } catch (cause: unknown) {
    if ((cause as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw cause
  }
  return entries.filter((entry) => entry.isFile() && STATE_FILE.test(entry.name)).map((entry) => entry.name).sort()
}
