import fs from 'node:fs'
import path from 'node:path'

import { dayOfInboxFile, INBOX_FOLDER_MAX } from '../../shared/scan/inbox.ts'
import { InboxFileNameSchema } from '../../shared/schemas/plan-inbox.ts'

/**
 * **The plan folder, listed** (SCAN-2, D-1270; the plan's §3B) — its plan files of the days asked for, with their size and time.
 * Nothing in the folder is ever written, moved or removed: `files.ts` opens a file to read it, and this looks at names.
 */
export interface PlanFile {
  readonly name: string
  readonly size_bytes: number
  /** Whole milliseconds, as the row holds them. */
  readonly mtime_ms: number
}

/** Null when the folder holds more than `INBOX_FOLDER_MAX` entries: counted entry by entry, so a flood is never read whole. */
export async function listPlanFiles(folder: string, days: ReadonlySet<string>): Promise<readonly PlanFile[] | null> {
  const names = await namesIn(folder)
  if (names === null) return null
  const files: PlanFile[] = []
  for (const name of names.filter((one) => InboxFileNameSchema.safeParse(one).success && days.has(dayOfInboxFile(one))).sort()) {
    const stat = await fs.promises.lstat(path.join(folder, name)).catch(() => null) // gone since, or held: the next look asks again
    // A link, a folder or a file with a second name is no plan file (`files.ts`), and is not opened.
    if (stat?.isFile() === true && stat.nlink === 1) files.push({ name, size_bytes: stat.size, mtime_ms: Math.trunc(stat.mtimeMs) })
  }
  return files
}

/** Whether the folder holds too many entries for a look to read any. */
export const isTooFull = async (folder: string): Promise<boolean> => (await namesIn(folder)) === null

async function namesIn(folder: string): Promise<string[] | null> {
  const names: string[] = []
  try {
    for await (const entry of await fs.promises.opendir(folder)) {
      names.push(entry.name)
      if (names.length > INBOX_FOLDER_MAX) return null
    }
  } catch (cause: unknown) {
    if ((cause as NodeJS.ErrnoException).code !== 'ENOENT') throw cause
  }
  return names
}
